import { describe, expect, it } from "bun:test";
import type { DiffResult, IngredientData } from "@gram-lang/analyzer";
import { MISE_EN_PLACE_MODES, REST_CHOICES } from "@gram-lang/kitchen";
import { exampleDatabase } from "../src/database";
import { invariantsById } from "../src/invariants";
import {
	BASE_URI,
	COMPOSE_SAMPLE,
	ENTRY_URI,
	isComposeSampled,
	twoFileProject,
} from "../src/modules";
import {
	LAYOUT_CHOICES,
	type Outcome,
	Prepared,
	SCALE_FACTORS,
} from "../src/prepared";

const RECIPE = `---
title: Brioche
portions: 4
---

## Dough ->&dough

[Mix] Mix @flour{500g}, @milk{25cl} and @butter{200g}.

Let it rest ~_{12-24h} in the fridge.

## Bake

[Bake] Bake &dough for ~Oven{25-30min}.
`;

/** `RECIPE` with trailing blank lines, the first `n` variants for which `keep` holds. */
const variants = (keep: (source: string) => boolean, n = 1) => {
	const out: string[] = [];
	for (let i = 0; out.length < n; i++) {
		const source = RECIPE + "\n".repeat(i);
		if (keep(source)) out.push(source);
	}
	return out;
};

/** A variant of `RECIPE` the composition sample keeps. */
const [SAMPLED] = variants(isComposeSampled) as [string];

const check = async (id: string, p: Prepared) => {
	const [invariant] = invariantsById([id]);
	return await invariant!.check(p);
};

const prepared = (source: string) => new Prepared(source, exampleDatabase());

const thrown = (message: string): Outcome<never> => ({
	ok: false,
	error: new RangeError(message),
	ms: 0,
});

const NO_CHANGE: DiffResult = {
	hasChanges: false,
	titleChanged: false,
	fromTitle: undefined,
	toTitle: undefined,
	meta: [],
	ingredients: [],
	preparations: [],
	timings: [],
	sections: [],
	temperatures: [],
	timers: [],
	checkpoints: [],
	modules: [],
} as unknown as DiffResult;

/** A source one of whose stages is replaced, the others computed for real. */
class With extends Prepared {
	constructor(
		source: string,
		readonly stages: {
			scaled?: Prepared["scaled"];
			laidOut?: Prepared["laidOut"];
			selfDiff?: Prepared["selfDiff"];
		},
		database: Record<string, IngredientData> = exampleDatabase(),
	) {
		super(source, database);
	}

	override get scaled() {
		return this.stages.scaled ?? super.scaled;
	}

	override get laidOut() {
		return this.stages.laidOut ?? super.laidOut;
	}

	override get selfDiff() {
		return this.stages.selfDiff ?? super.selfDiff;
	}
}

describe("the pipeline invariants hold on a real recipe", () => {
	for (const id of [
		"scale-no-throw",
		"scheduler-modes-no-throw",
		"diff-reflexive",
		"compose-memory-host",
	])
		it(id, async () => {
			expect(await check(id, prepared(SAMPLED))).toBeNull();
		});

	it("compose-memory-host composes every importer shape", async () => {
		const sampled = variants(isComposeSampled, 40);
		const outcomes = await Promise.all(
			sampled.map((source) => prepared(source).composed),
		);
		expect(outcomes.every((o) => o?.ok)).toBe(true);
		expect(new Set(outcomes.map((o) => o?.shape)).size).toBe(4);
	});

	it("compose-memory-host composes one input in COMPOSE_SAMPLE, and skips the others", async () => {
		const sources = Array.from({ length: 3000 }, (_, i) => `${RECIPE}${i}`);
		const rate = sources.filter(isComposeSampled).length / sources.length;
		expect(Math.abs(rate - 1 / COMPOSE_SAMPLE)).toBeLessThan(0.03);
		const [skipped] = variants((s) => !isComposeSampled(s)) as [string];
		expect(await prepared(skipped).composed).toBeNull();
		expect(await check("compose-memory-host", prepared(skipped))).toBeNull();
	});

	it("scale-no-throw scales by every factor", () => {
		const scaled = prepared(RECIPE).scaled!;
		expect(scaled.map((s) => s.factor)).toEqual([...SCALE_FACTORS]);
		expect(
			scaled.map((s) => (s.outcome.ok ? s.outcome.value.meta?.portions : null)),
		).toEqual(["2", "8", "14.8"]);
	});

	it("scheduler-modes-no-throw lays out every choice the reader can make", () => {
		expect(LAYOUT_CHOICES).toHaveLength(
			MISE_EN_PLACE_MODES.length * REST_CHOICES.length,
		);
		const sheets = prepared(RECIPE).laidOut!;
		expect(sheets.every((s) => s.outcome.ok)).toBe(true);
		// The rest written as a range lasts as `rests` says: the choice reaches layout().
		const length = (rests: string) =>
			JSON.stringify(
				sheets.find(
					(s) =>
						s.choice.rests === rests && s.choice.miseEnPlace === "perSection",
				)?.outcome,
			);
		expect(length("shortest")).not.toBe(length("longest"));
	});

	it("an input that does not parse skips the stages built on the compilation", () => {
		const p = prepared("~{");
		expect(p.parse.ok).toBe(false);
		expect(p.scaled).toBeNull();
		expect(p.laidOut).toBeNull();
		expect(p.selfDiff).toBeNull();
	});
});

describe("the pipeline invariants report a failure", () => {
	it("scale-no-throw names the factor", async () => {
		const p = new With(RECIPE, {
			scaled: [
				{ factor: 0.5, outcome: { ok: true, value: {} as never, ms: 0 } },
				{ factor: 2, outcome: thrown("boom") },
			],
		});
		expect((await check("scale-no-throw", p))?.message).toBe(
			"applyScale ×2 threw RangeError: boom",
		);
	});

	it("scheduler-modes-no-throw names the choice", async () => {
		const p = new With(RECIPE, {
			laidOut: [
				{
					choice: { miseEnPlace: "perDay", rests: "longest" },
					outcome: thrown("boom"),
				},
			],
		});
		expect((await check("scheduler-modes-no-throw", p))?.message).toBe(
			"layout + runSheet (perDay, longest) threw RangeError: boom",
		);
	});

	it("diff-reflexive names the lists that changed", async () => {
		const p = new With(RECIPE, {
			selfDiff: {
				ok: true,
				ms: 0,
				value: {
					...NO_CHANGE,
					hasChanges: true,
					titleChanged: true,
					timers: [{} as never],
				},
			},
		});
		expect((await check("diff-reflexive", p))?.message).toBe(
			"diffRecipes(r, r) reports changes in title, timers",
		);
	});

	it("diff-reflexive catches hasChanges with nothing changed", async () => {
		const p = new With(RECIPE, {
			selfDiff: { ok: true, ms: 0, value: { ...NO_CHANGE, hasChanges: true } },
		});
		expect((await check("diff-reflexive", p))?.message).toBe(
			"diffRecipes(r, r) has hasChanges with every list empty",
		);
	});

	it("compose-memory-host names the stage and the importer", async () => {
		// A database that throws on any lookup: the first stage to read it fails.
		const exploding = new Proxy({} as Record<string, IngredientData>, {
			get: () => {
				throw new RangeError("boom");
			},
			ownKeys: () => {
				throw new RangeError("boom");
			},
		});
		const p = new Prepared(SAMPLED, exploding);
		const v = await check("compose-memory-host", p);
		expect(v?.message).toMatch(
			/^\w+ threw RangeError: boom \((default import|retro-planned bare use|stocked import|destructured import)\)$/,
		);
	});
});

describe("twoFileProject", () => {
	it("puts the source behind an importer, the same one every time", () => {
		const project = twoFileProject(RECIPE);
		expect(project.files[BASE_URI]).toBe(RECIPE);
		expect(project.files[ENTRY_URI]).toContain('@use "');
		expect(twoFileProject(RECIPE)).toEqual(project);
	});

	it("reaches every importer shape", () => {
		const shapes = new Set(
			Array.from(
				{ length: 64 },
				(_, i) => twoFileProject(`${RECIPE}${i}`).shape,
			),
		);
		expect([...shapes].sort()).toEqual([
			"default import",
			"destructured import",
			"retro-planned bare use",
			"stocked import",
		]);
	});

	it("destructures the first reference the base writes, else imports by default", () => {
		const shapes = (source: string) =>
			new Set(
				Array.from({ length: 64 }, (_, i) => twoFileProject(`${source}${i}`)),
			);
		const destructured = [...shapes(RECIPE)].find(
			(p) => p.shape === "destructured import",
		);
		expect(destructured?.files[ENTRY_URI]).toContain("as { &dough }");
		const noRef = [...shapes("## A\n\nMix @flour{1g}.\n")].map((p) => p.shape);
		expect(noRef).not.toContain("destructured import");
	});

	it("stocks the base only in the stocked shape", () => {
		for (let i = 0; i < 32; i++) {
			const p = twoFileProject(`${RECIPE}${i}`);
			expect(p.stock.has(BASE_URI)).toBe(p.shape === "stocked import");
		}
	});
});
