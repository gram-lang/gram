import {
	analyze,
	type DiffResult,
	diffRecipes,
	type IngredientData,
} from "@gram-lang/analyzer";
import { formatGram } from "@gram-lang/format";
import {
	applyScale,
	type CompilationResult,
	compile,
	layout,
	MISE_EN_PLACE_MODES,
	type MiseEnPlaceMode,
	REST_CHOICES,
	type RestChoice,
} from "@gram-lang/kitchen";
import {
	composeRecipe,
	createMemoryHost,
	finalizeComposed,
	loadModuleGraph,
} from "@gram-lang/modules";
import {
	type AppliedFix,
	applyPreferredFixes,
	type LintDiagnostic,
	type LintInput,
	lintDocument,
	type TextPatch,
} from "@gram-lang/modules/lint";
import { GramParseError, getAST, type RecipeAST } from "@gram-lang/parser";
import {
	ALL_DAY,
	type Availability,
	type RunSheet,
	runSheet,
	type ServeCandidate,
	tryServeAt,
} from "@gram-lang/scheduler";
import {
	ENTRY_URI,
	isComposeSampled,
	type TwoFileProject,
	twoFileProject,
} from "./modules";

export type Outcome<T> =
	| { ok: true; value: T; ms: number }
	| { ok: false; error: unknown; ms: number };

/** The scale factors `applyScale` is tried with: down, up, and a factor that rounds badly. */
export const SCALE_FACTORS = [0.5, 2, 3.7] as const;

/** Every timeline the reader can ask for, one per choice of mise en place and rests. */
export const LAYOUT_CHOICES: readonly {
	miseEnPlace: MiseEnPlaceMode;
	rests: RestChoice;
}[] = MISE_EN_PLACE_MODES.flatMap((miseEnPlace) =>
	REST_CHOICES.map((rests) => ({ miseEnPlace, rests })),
);

/** The serving time `tryServeAt` is tried at, read in `SERVE_TIME_ZONE`. */
export const SERVE_AT = "2026-10-17T20:00";
/** UTC: the local times of the plan are its instants, no daylight saving in the way. */
export const SERVE_TIME_ZONE = "UTC";

/**
 * The availabilities a serving time is tried with: all day (nothing to
 * move), then the evenings and mornings of a working week, so that rests
 * written as a range get stretched or shrunk to fit.
 */
export const SERVE_AVAILABILITIES: readonly {
	name: string;
	availability: Availability;
}[] = [
	{ name: "all day", availability: ALL_DAY },
	{
		name: "mornings and evenings",
		availability: {
			daily: [
				{ start: "07:00", end: "09:00" },
				{ start: "18:00", end: "23:00" },
			],
			weekdays: { sat: [{ start: "08:00", end: "22:00" }] },
		},
	},
];

/**
 * The longest plan `tryServeAt` is tried on, in minutes: a year, like the
 * search of `findServeTimes`. The projection reads the availability day by
 * day over the whole plan (`availableIntervals`), so a rest of centuries
 * (which the compiler already warns about) costs seconds, not a bug of the
 * contract `serve-contract` checks.
 */
export const SERVE_MAX_MINUTES = 366 * 24 * 60;

/** The stage of the two-file chain that failed, and how. */
export type ComposeOutcome =
	| { ok: true; shape: string }
	| { ok: false; shape: string; stage: string; error: unknown };

function attempt<T>(fn: () => T): Outcome<T> {
	const start = performance.now();
	try {
		const value = fn();
		return { ok: true, value, ms: performance.now() - start };
	} catch (error) {
		return { ok: false, error, ms: performance.now() - start };
	}
}

type Formatted = ReturnType<typeof formatGram>;

/** The uri the fuzzed source is linted under. */
export const FUZZ_URI = "fuzz.gram";

/** The preferred fixes of the lint applied once, and the fixed text prepared in turn. */
export interface Fixed {
	applied: AppliedFix[];
	/** Every patch applied, in text order (they never overlap). */
	patches: TextPatch[];
	after: Prepared;
}

/**
 * Everything the invariants look at, computed once per input and only when
 * an invariant asks for it: the same string is never parsed twice.
 * A stage whose input stage failed is `null`.
 */
export class Prepared {
	readonly #cache = new Map<string, unknown>();

	constructor(
		readonly source: string,
		readonly database: Record<string, IngredientData>,
	) {}

	#memo<T>(key: string, fn: () => T): T {
		if (!this.#cache.has(key)) this.#cache.set(key, fn());
		return this.#cache.get(key) as T;
	}

	get parse(): Outcome<RecipeAST> {
		return this.#memo("parse", () => attempt(() => getAST(this.source)));
	}

	get compile(): Outcome<CompilationResult> | null {
		return this.#memo("compile", () => {
			const parsed = this.parse;
			return parsed.ok ? attempt(() => compile(parsed.value)) : null;
		});
	}

	get analyze(): Outcome<unknown> | null {
		return this.#memo("analyze", () => {
			const compiled = this.compile;
			return compiled?.ok
				? attempt(() => analyze(compiled.value, this.database))
				: null;
		});
	}

	/** `applyScale` on the compilation, once per factor of `SCALE_FACTORS`. */
	get scaled():
		| { factor: number; outcome: Outcome<CompilationResult> }[]
		| null {
		return this.#memo("scaled", () => {
			const compiled = this.compile;
			if (!compiled?.ok) return null;
			return SCALE_FACTORS.map((factor) => ({
				factor,
				outcome: attempt(() => applyScale(compiled.value, factor)),
			}));
		});
	}

	/**
	 * `layout()` of the compiled task graph under every choice of
	 * `LAYOUT_CHOICES`, then `runSheet()` of each timeline without a serving
	 * time, as the run sheet view asks for it.
	 */
	get laidOut():
		| {
				choice: (typeof LAYOUT_CHOICES)[number];
				outcome: Outcome<RunSheet>;
		  }[]
		| null {
		return this.#memo("laidOut", () => {
			const compiled = this.compile;
			if (!compiled?.ok) return null;
			const graph = compiled.value.tasks;
			return LAYOUT_CHOICES.map((choice) => ({
				choice,
				outcome: attempt(() =>
					runSheet(layout(graph, choice).schedule, { graph, title: "Fuzz" }),
				),
			}));
		});
	}

	/**
	 * `tryServeAt` of the compiled task graph at `SERVE_AT`, once per
	 * availability of `SERVE_AVAILABILITIES`, with the default layout. Null
	 * for a plan that may last more than `SERVE_MAX_MINUTES`, its rests
	 * stretched to the longest.
	 */
	get served(): { name: string; outcome: Outcome<ServeCandidate> }[] | null {
		return this.#memo("served", () => {
			const compiled = this.compile;
			if (!compiled?.ok) return null;
			const graph = compiled.value.tasks;
			const stretch = graph.tasks.reduce(
				(sum, t) =>
					t.kind === "passive" &&
					t.duration.min !== undefined &&
					t.duration.max !== undefined
						? sum + (t.duration.max - t.duration.min)
						: sum,
				0,
			);
			if (compiled.value.schedule.totalTime + stretch > SERVE_MAX_MINUTES)
				return null;
			return SERVE_AVAILABILITIES.map(({ name, availability }) => ({
				name,
				outcome: attempt(() =>
					tryServeAt(
						{ graph, title: "Fuzz" },
						{ serveAt: SERVE_AT, timeZone: SERVE_TIME_ZONE, availability },
						SERVE_AT,
					),
				),
			}));
		});
	}

	/**
	 * `diffRecipes` of the compilation against a deep copy of itself: a copy,
	 * so that a comparison that only holds by reference does not hide a
	 * difference the differ would report between two compilations of one file.
	 */
	get selfDiff(): Outcome<DiffResult> | null {
		return this.#memo("selfDiff", () => {
			const compiled = this.compile;
			if (!compiled?.ok) return null;
			return attempt(() =>
				diffRecipes(
					compiled.value as Parameters<typeof diffRecipes>[0],
					structuredClone(compiled.value) as Parameters<typeof diffRecipes>[1],
				),
			);
		});
	}

	/** The two-file project built around the source (see `modules.ts`). */
	get project(): TwoFileProject {
		return this.#memo("project", () => twoFileProject(this.source));
	}

	/**
	 * The source composed as a base module behind a small importer, on an
	 * in-memory host, through the chain every surface runs: `loadModuleGraph`,
	 * `composeRecipe`, `compile`, `finalizeComposed`, then `analyze` with the
	 * stocked imports' synthetic ingredients. Asynchronous because loading a
	 * graph is. Null for an input left out of the sample (`isComposeSampled`).
	 */
	get composed(): Promise<ComposeOutcome | null> {
		return this.#memo("composed", async (): Promise<ComposeOutcome | null> => {
			if (!isComposeSampled(this.source)) return null;
			const { shape, files, stock } = this.project;
			let stage = "loadModuleGraph";
			try {
				const graph = await loadModuleGraph(ENTRY_URI, createMemoryHost(files));
				stage = "composeRecipe";
				const composed = composeRecipe(graph, { db: this.database, stock });
				stage = "compile";
				const compiled = compile(composed.ast);
				stage = "finalizeComposed";
				const final = finalizeComposed(compiled, composed);
				stage = "analyze";
				analyze(final, {
					...composed.syntheticIngredients,
					...this.database,
				});
				return { ok: true, shape };
			} catch (error) {
				return { ok: false, shape, stage, error };
			}
		});
	}

	get format(): Outcome<Formatted> {
		return this.#memo("format", () => attempt(() => formatGram(this.source)));
	}

	/**
	 * `formatGram` given the source's own AST, as the language server calls
	 * it; null when the source does not parse.
	 */
	get formatWithAst(): Outcome<Formatted> | null {
		return this.#memo("formatWithAst", () => {
			const parsed = this.parse;
			return parsed.ok
				? attempt(() => formatGram(this.source, { ast: parsed.value }))
				: null;
		});
	}

	/**
	 * `lintDocument` on the source, as the language server calls it: the AST
	 * and the analyzed recipe when they exist, the parse error otherwise.
	 */
	get lint(): Outcome<LintDiagnostic[]> {
		return this.#memo("lint", () => {
			const parsed = this.parse;
			const analyzed = this.analyze;
			const parseError =
				!parsed.ok && parsed.error instanceof GramParseError
					? { message: parsed.error.message, offset: parsed.error.offset }
					: null;
			return attempt(() =>
				lintDocument({
					uri: FUZZ_URI,
					text: this.source,
					ast: parsed.ok ? parsed.value : null,
					parseError,
					compilation: analyzed?.ok
						? (analyzed.value as { result: LintInput["compilation"] }).result
						: this.compile?.ok
							? this.compile.value
							: null,
					ingredientDB: this.database,
				}),
			);
		});
	}

	/**
	 * `applyPreferredFixes` on the lint, as one pass of `gram check --fix`;
	 * null when the lint threw.
	 */
	get fixed(): Fixed | null {
		return this.#memo("fixed", () => {
			const linted = this.lint;
			if (!linted.ok) return null;
			const { text, applied } = applyPreferredFixes(
				this.source,
				FUZZ_URI,
				linted.value,
			);
			const patches = applied
				.flatMap((a) =>
					a.fix.edits.flatMap((e) => (e.kind === "patch" ? e.patches : [])),
				)
				.sort((a, b) => a.start - b.start);
			return { applied, patches, after: new Prepared(text, this.database) };
		});
	}

	/**
	 * The source with every line ending (`\r\n`, `\r` or `\n`) rewritten to
	 * `eol`, prepared in turn; this very instance when nothing changes.
	 */
	withLineEndings(eol: "\n" | "\r\n" | "\r"): Prepared {
		return this.#memo(`eol:${JSON.stringify(eol)}`, () => {
			const source = this.source.replace(/\r\n|\r|\n/g, eol);
			return source === this.source
				? this
				: new Prepared(source, this.database);
		});
	}

	/** `formatGram` run again on its own output. */
	get reformat(): Outcome<Formatted> | null {
		return this.#memo("reformat", () => {
			const formatted = this.format;
			return formatted.ok
				? attempt(() => formatGram(formatted.value.content))
				: null;
		});
	}

	/** The formatted source, parsed then compiled. */
	get formattedCompile(): {
		parse: Outcome<RecipeAST>;
		compile: Outcome<CompilationResult> | null;
	} | null {
		return this.#memo("formattedCompile", () => {
			const formatted = this.format;
			if (!formatted.ok) return null;
			const parse = attempt(() => getAST(formatted.value.content));
			return {
				parse,
				compile: parse.ok ? attempt(() => compile(parse.value)) : null,
			};
		});
	}
}
