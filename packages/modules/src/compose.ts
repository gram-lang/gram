import {
	ASTNodeType,
	type RecipeAST,
	type SectionAST,
	type StepAST,
	type IngredientAST,
	type ImportBinding,
	type ImportDecl,
	type Location,
	type Meta,
} from "@gram-lang/parser";
import {
	compile,
	scaleAst,
	slugify,
	cleanRegistryName,
	WarningCode,
	pushWarning,
	deprecatedFrontmatterKeysIn,
	invalidFrontmatterValuesIn,
	forEachStep,
	type Warning,
	type CompilationResult,
	type DeferredImport,
} from "@gram-lang/kitchen";
import { ModuleWarningCode, pushModuleWarning } from "./warnings";
import type {
	ModuleInfo,
	ComposedSection,
	ComposedCompilationResult,
} from "./types";
import {
	analyze,
	type AnalyzedCompilationResult,
	type IngredientData,
} from "@gram-lang/analyzer";
import type { ModuleGraph } from "./host";
import { computeExports, type ExportInfo } from "./exports";
import {
	buildRenameTable,
	applyRename,
	checkRenameCollisions,
	collectIntermediateNames,
} from "./rename";
import { computeScaleFactor, resolveYield } from "./yield";

export interface ComposeOptions {
	db: Record<string, IngredientData>;
	lang?: string;
	// Yield measurements are memoized by URI — share one Map across a whole
	// `gram build`/`gram shop` run (Phase F.1) so a base imported by 50
	// recipes is compiled+analyzed once, not 50 times. Callers own the
	// Map's lifetime; this package never keeps a module-level singleton.
	cache?: Map<string, AnalyzedCompilationResult>;
	// URIs (already resolved, matching what `ModuleHost.resolve()` produces —
	// never a raw specifier string) the reader already has on hand for this
	// particular build/shop invocation. Resolution and CLI-arg parsing are
	// the caller's job (`packages/cli`) — this package stays free of
	// argv/config-file concerns.
	stock?: Set<string>;
}

/**
 * One insertion of a module into the composed document, for format 2
 * (`ModuleEntry2`): the same file inserted twice (a diamond, or two `@use` of
 * it) is two insertions, where format 1's `modules` keeps one entry per uri.
 * A stocked insertion has no children: nothing of the module is inserted.
 */
export interface ModuleInsertion {
	info: ModuleInfo;
	/** Every local name the `@use` binds (a destructured import binds several). */
	bindings: string[];
	/** The insertions of the module's own imports, in source order. */
	children: ModuleInsertion[];
}

export interface ComposeResult {
	ast: RecipeAST;
	warnings: Warning[];
	modules: ModuleInfo[];
	// Aligned 1:1 with `groupIntoSections(ast.children)` — `undefined` for a
	// section that belongs to the entry document itself, a `ModuleInfo` for
	// one spliced in from a module. `finalizeComposed` uses this to tag
	// `ProcessedSection.module` after `compile()` runs, since compiled
	// output carries no location info to correlate a section back to its
	// origin any other way.
	sectionOrigins: (ModuleInfo | undefined)[];
	// The entry's own imports, in source order, each with the insertions of
	// its module's imports: the tree format 2 lists (`ModuleEntry2`).
	insertions: ModuleInsertion[];
	// Aligned 1:1 with `sectionOrigins`: the insertion a section comes from,
	// one node of `insertions` (the innermost one).
	sectionInsertions: (ModuleInsertion | undefined)[];
	// Per-slug synthetic `ingredients.yaml`-shaped entries for every stocked
	// leaf, derived from the imported module's own real composition — merged
	// into the analyzer's `database` argument by the caller (never mutated
	// here) so a stocked import's mass/nutrition keeps counting toward the
	// host's totals despite never being spliced into the timeline.
	syntheticIngredients: Record<string, IngredientData>;
	// The subset of `options.stock` that actually matched a `@use` somewhere
	// in this composition — lets the caller warn once, at the end of a whole
	// glob-driven invocation, about a `--stock` entry that never matched
	// anything (UNUSED_STOCK_SPECIFIER, a CLI-level diagnostic).
	usedStock: Set<string>;
}

// --- small local helpers (kept here rather than as their own module: each
// is a handful of lines, single call site) ---

// One row of the edit-distance table, reused across rows: O(|b|) memory.
function levenshtein(a: string, b: string): number {
	const row = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		let diagonal = row[0]!;
		row[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const above = row[j]!;
			row[j] =
				a[i - 1] === b[j - 1]
					? diagonal
					: 1 + Math.min(above, row[j - 1]!, diagonal);
			diagonal = above;
		}
	}
	return row[b.length]!;
}

function fuzzySuggest(name: string, candidates: string[]): string | undefined {
	let best: string | undefined;
	let bestDist = Infinity;
	candidates.forEach((c) => {
		const d = levenshtein(name, c);
		if (d < bestDist) {
			bestDist = d;
			best = c;
		}
	});
	return bestDist <= Math.max(2, Math.ceil(name.length / 3)) ? best : undefined;
}

function stampUri(sections: SectionAST[], uri: string): void {
	const stamp = (node: { loc?: Location }) => {
		if (node.loc) node.loc.uri = uri;
	};
	sections.forEach((section) => {
		stamp(section);
		if (section.intermediateDecl) stamp(section.intermediateDecl);
		// The module's own anchor; a host's `@use` anchor is moved onto the
		// section only after this, and keeps the host's location.
		if (section.retroPlanning) stamp(section.retroPlanning);
		section.children.forEach((child) => {
			stamp(child);
			if (child.type === ASTNodeType.Step) {
				(child as StepAST).children.forEach((c) => {
					stamp(c);
					if (c.type === ASTNodeType.Alternative) {
						c.options.forEach((opt) => {
							stamp(opt);
						});
					}
				});
			}
		});
	});
}

function hasBaker(ing: IngredientAST): boolean {
	return ing.modifiers.includes("*");
}

/**
 * Baker's `*` doesn't survive a module boundary (§D.6) — compile() itself
 * throws on two `*`s in one document, and baker's math for "tart plus
 * imported pastry" has no coherent meaning anyway. Mutates `sections` in
 * place: its only caller passes the fresh, exclusively-owned array
 * `applyRename` just cloned for this one splice, never a cached/shared one.
 */
function dropBakersReference(sections: SectionAST[]): {
	sections: SectionAST[];
	dropped: boolean;
} {
	const hasAny = sections.some((section) =>
		section.children.some(
			(child) =>
				child.type === ASTNodeType.Step &&
				(child as StepAST).children.some((c) => {
					if (c.type === ASTNodeType.Ingredient) return hasBaker(c);
					if (c.type === ASTNodeType.Alternative) {
						return c.options.some(
							(opt) => opt.type === ASTNodeType.Ingredient && hasBaker(opt),
						);
					}
					return false;
				}),
		),
	);
	if (!hasAny) return { sections, dropped: false };

	const strip = (ing: IngredientAST) => {
		ing.modifiers = ing.modifiers.filter((m) => m !== "*");
	};
	sections.forEach((section) => {
		section.children.forEach((child) => {
			if (child.type !== ASTNodeType.Step) return;
			(child as StepAST).children.forEach((c) => {
				if (c.type === ASTNodeType.Ingredient && hasBaker(c)) strip(c);
				else if (c.type === ASTNodeType.Alternative) {
					c.options.forEach((opt) => {
						if (opt.type === ASTNodeType.Ingredient && hasBaker(opt))
							strip(opt);
					});
				}
			});
		});
	});
	return { sections, dropped: true };
}

/**
 * A module with no `->&` at all (the common "just a sequence of steps"
 * case) has nothing for the rename table to rename *from* — its default
 * export's `ExportInfo.name` is the literal placeholder `"default"`, which
 * doesn't actually appear anywhere in the section. Synthesizes a real
 * `->&` declaration on that section first, so `buildRenameTable`/
 * `applyRename` have something to find. A no-op when the section already
 * declares one (every named export, and a default that happens to reuse a
 * real one) — `computeExports` (§A.4) only ever leaves this placeholder for
 * the "no `->&` anywhere" case.
 */
function ensureExportDecl(sections: SectionAST[], info: ExportInfo): void {
	const section = sections[info.sectionIndex];
	if (section && !section.intermediateDecl) {
		section.intermediateDecl = {
			type: ASTNodeType.IntermediateDecl,
			name: info.name,
		};
	}
}

/** Every `&name` referenced anywhere in `children` — walked once per record so each of its imports' bindings can check membership in O(1) instead of re-walking the tree per binding. */
function collectReferencedNames(children: RecipeAST["children"]): Set<string> {
	const names = new Set<string>();
	forEachStep(children, (step) => {
		step.children.forEach((c) => {
			if (c.type === ASTNodeType.Reference) names.add(c.name);
		});
	});
	return names;
}

function parseDensityEntries(meta: Meta): Map<string, string> {
	const raw = meta.densities;
	const entries = Array.isArray(raw)
		? raw
		: typeof raw === "string"
			? [raw]
			: [];
	const map = new Map<string, string>();
	entries.forEach((entry) => {
		const idx = entry.indexOf(":");
		if (idx === -1) return;
		map.set(entry.slice(0, idx).trim(), entry.slice(idx + 1).trim());
	});
	return map;
}

/**
 * A deprecated key in a spliced module's frontmatter (`servings`, `yield`,
 * `yields`), or a known key with a value Gram cannot read
 * (INVALID_FRONTMATTER_VALUE), or a part of it the parser left out
 * (UNREAD_FRONTMATTER_LINE), reported on the `@use` line that imports it, like
 * DENSITY_OVERRIDE_SHADOWED: the module's frontmatter never reaches the
 * composed AST, so kitchen cannot see it. The `uri` is the importing file's,
 * so a transitive import is anchored where it is written.
 */
function warnModuleFrontmatter(
	depMeta: Meta,
	depUnread: RecipeAST["unreadFrontmatter"],
	decl: ImportDecl,
	importerUri: string,
	warnings: Warning[],
): void {
	// @remove-in: 2.0.0 [frontmatter-servings-yield] (this loop only)
	for (const payload of deprecatedFrontmatterKeysIn(depMeta)) {
		pushWarning(warnings, WarningCode.DEPRECATED_FRONTMATTER_KEY, {
			...payload,
			specifier: decl.specifier,
			...(decl.loc && { loc: { ...decl.loc, uri: importerUri } }),
		});
	}
	for (const payload of invalidFrontmatterValuesIn(depMeta)) {
		pushWarning(warnings, WarningCode.INVALID_FRONTMATTER_VALUE, {
			...payload,
			specifier: decl.specifier,
			...(decl.loc && { loc: { ...decl.loc, uri: importerUri } }),
		});
	}
	// One warning per kind: the module's own lines are not in this file.
	for (const kind of new Set((depUnread ?? []).map((u) => u.kind))) {
		pushWarning(warnings, WarningCode.UNREAD_FRONTMATTER_LINE, {
			kind,
			specifier: decl.specifier,
			...(decl.loc && { loc: { ...decl.loc, uri: importerUri } }),
		});
	}
}

/** Merges a spliced module's `densities:` into the (recursively-)host's own — the host always wins on conflict (§D.6), warned via DENSITY_OVERRIDE_SHADOWED when the values actually differ. */
function mergeDensities(
	hostMeta: Meta,
	depMeta: Meta,
	specifier: string,
	loc: Location | undefined,
	warnings: Warning[],
): Meta {
	const depEntries = parseDensityEntries(depMeta);
	if (depEntries.size === 0) return hostMeta;

	const hostEntries = parseDensityEntries(hostMeta);
	const merged = new Map(hostEntries);
	depEntries.forEach((depValue, ingredient) => {
		const hostValue = merged.get(ingredient);
		if (hostValue === undefined) {
			merged.set(ingredient, depValue);
		} else if (hostValue !== depValue) {
			pushModuleWarning(warnings, ModuleWarningCode.DENSITY_OVERRIDE_SHADOWED, {
				ingredient,
				specifier,
				hostValue: parseFloat(hostValue),
				moduleValue: parseFloat(depValue),
				loc,
			});
		}
	});

	return {
		...hostMeta,
		densities: [...merged.entries()].map(([k, v]) => `${k}:${v}`),
	};
}

interface Resolved {
	ast: RecipeAST;
	exports: Map<string, ExportInfo>;
	sectionOrigins: (ModuleInfo | undefined)[];
	insertions: ModuleInsertion[];
	sectionInsertions: (ModuleInsertion | undefined)[];
}

/**
 * The insertion of `dep` under `info`, with a fresh copy of `dep`'s own
 * insertions: `dep` is resolved once and may be inserted several times, and
 * each insertion of it inserts its imports again. `copies` maps each node of
 * `dep`'s tree to its copy, to place `dep`'s sections.
 */
function insertionOf(
	dep: Resolved | undefined,
	info: ModuleInfo,
	bindings: readonly ImportBinding[],
): { node: ModuleInsertion; copies: Map<ModuleInsertion, ModuleInsertion> } {
	const copies = new Map<ModuleInsertion, ModuleInsertion>();
	const copy = (n: ModuleInsertion): ModuleInsertion => {
		const c: ModuleInsertion = {
			info: n.info,
			bindings: n.bindings,
			children: n.children.map(copy),
		};
		copies.set(n, c);
		return c;
	};
	const node: ModuleInsertion = {
		info,
		bindings: bindings.map((b) => b.local),
		children: dep ? dep.insertions.map(copy) : [],
	};
	return { node, copies };
}

/** One resolved `@use` with at least one valid binding, as both splice modes see it. */
interface ImportSite {
	decl: ImportDecl;
	dep: Resolved;
	depUri: string;
	depTitle: string | null;
	/** The bindings whose export exists (MODULE_EXPORT_NOT_FOUND already raised for the others). */
	bindings: ImportBinding[];
	/** The composition's warning list, appended to in place. */
	warnings: Warning[];
}

/**
 * A `--stock`ed import: no AST splice at all, zero timeline cost. Returns the
 * deferred import that registers the binding (as `is_module_synthetic`, via
 * kitchen's degraded registration path) once it lands on the importer's
 * `imports`, and one synthetic shopping-list leaf per binding, sourced from
 * the module's own real composition (empty when the module has no nutrition
 * data to source it from).
 */
function synthesizeStockedImport(
	{ decl, dep, depTitle, bindings, warnings }: ImportSite,
	depAnalyzed: AnalyzedCompilationResult,
	db: Record<string, IngredientData>,
): { deferred: DeferredImport; synthetic: Record<string, IngredientData> } {
	if (decl.retroPlanning) {
		pushModuleWarning(
			warnings,
			ModuleWarningCode.STOCKED_RETRO_PLANNING_IGNORED,
			{
				specifier: decl.specifier,
				loc: decl.retroPlanning.loc ?? decl.loc,
			},
		);
	}

	bindings.forEach((binding) => {
		if (slugify(cleanRegistryName(binding.local)) in db) {
			pushModuleWarning(
				warnings,
				ModuleWarningCode.MODULE_BINDING_SHADOWS_INGREDIENT,
				{
					binding: binding.local,
					specifier: decl.specifier,
					loc: decl.loc,
				},
			);
		}
	});

	const deferred: DeferredImport = {
		type: ASTNodeType.ImportDecl,
		specifier: decl.specifier,
		bindings,
		registryKind: "module_synthetic",
		title: depTitle,
		loc: decl.loc,
	};

	if (bindings.length > 1) {
		pushModuleWarning(
			warnings,
			ModuleWarningCode.STOCKED_DESTRUCTURED_NUTRITION_BLENDED,
			{ specifier: decl.specifier, loc: decl.loc },
		);
	}

	const synthetic: Record<string, IngredientData> = {};
	const depTotalMass = depAnalyzed.metrics.totalMass;
	const depNutrition = depAnalyzed.metrics.nutrition;
	// `basis.mass` is `accountedMass` (analyzer/nutrition.ts): the mass
	// of only the base's own ingredients that actually carry nutrition
	// data, which can be less than the base's full `totalMass`
	// whenever one of its ingredients has no database entry.
	const depAccountedMass = depNutrition?.basis?.mass;
	// The *same* basis the import's own scale factor was computed against —
	// only sound for a single binding, though: each export has its *own*
	// yield basis (an undeclared one is measured per-section, not
	// module-wide), and a destructured import already blends every bound
	// export's mass into one shared profile
	// (STOCKED_DESTRUCTURED_NUTRITION_BLENDED). Picking one export's own
	// basis there would apply *its* yield to every other export's own usage
	// too — worse than the flat `depTotalMass` the blended case already
	// accepts as approximate.
	const primaryExportInfo =
		bindings.length === 1 ? dep.exports.get(bindings[0]!.exported) : undefined;
	const yieldBasisMass =
		(primaryExportInfo && resolveYield(depAnalyzed, primaryExportInfo).value) ??
		depTotalMass;
	if (
		depNutrition?.per100g &&
		depAccountedMass !== undefined &&
		yieldBasisMass > 0
	) {
		// Deliberately not `depNutrition.per100g` as-is — it's per 100 g
		// of `accountedMass`, not of `yieldBasisMass` (the mass the scale
		// factor, and thus the *inlined* splice, actually scales against — see
		// `resolveYield` above). Rescale by `accountedMass /
		// yieldBasisMass` first, so a missing-nutrition-data ingredient's
		// share of the mass isn't silently assumed to carry the same
		// density as the rest. This keeps a stocked import's contribution
		// within one rounding step of its inlined-and-scaled equivalent —
		// the invariant the module-imports docs promise ("switching
		// --stock on or off never changes what the recipe is").
		const nutritionPerYieldBasis = Object.fromEntries(
			Object.entries(depNutrition.per100g).map(([key, value]) => [
				key,
				value * (depAccountedMass / yieldBasisMass),
			]),
		) as typeof depNutrition.per100g;

		bindings.forEach((binding) => {
			synthetic[slugify(cleanRegistryName(binding.local))] = {
				name: binding.local,
				nutrition: nutritionPerYieldBasis,
				// Discrete/bare references (`&pate{1}`, `&pate` with no
				// unit) resolve via mass_standardization.ts's `unit_weight`
				// path, not a mass unit — without this, standardizeMass
				// returns null for anything but an explicit mass-unit
				// quantity (`{300g}`), silently dropping the leaf from
				// mass/nutrition totals. Uses the module's real measured
				// mass, not `yieldBasisMass` — a bare/discrete reference is
				// about how much the thing physically weighs, not about
				// whichever export section drove the scale factor.
				physical: { unit_weight: depTotalMass },
			};
		});
	}

	return { deferred, synthetic };
}

/**
 * A non-stocked import: the module's sections, scaled by `factor`, renamed
 * to the importer's bindings, stripped of baker's `*` and stamped with the
 * module's uri, ready to prepend to the importer's own sections. Returns
 * them with their origins (aligned 1:1) and the module's own deferred
 * imports, which travel with its sections. `claimedIds` is the importer's,
 * shared across its imports to detect SCOPE_CONFLICT between them.
 */
function spliceInlineImport(
	{ decl, dep, depUri, depTitle, bindings, warnings }: ImportSite,
	factor: number,
	info: ModuleInfo,
	claimedIds: Set<string>,
): {
	sections: SectionAST[];
	origins: (ModuleInfo | undefined)[];
	deferred: DeferredImport[];
} {
	const scaledAst = scaleAst(dep.ast, factor);
	const scaledSections = scaledAst.children as SectionAST[];

	bindings.forEach((binding) => {
		const exportInfo = dep.exports.get(binding.exported);
		if (exportInfo) ensureExportDecl(scaledSections, exportInfo);
	});

	const table = buildRenameTable(scaledSections, dep.exports, bindings);
	// `scaleAst` cloned unless the factor is 1: rename that private copy in
	// place rather than cloning it a second time.
	const renamed = applyRename(scaledSections, table, {
		inPlace: scaledAst !== dep.ast,
	});
	const { sections: debakered, dropped } = dropBakersReference(renamed);
	if (dropped) {
		pushModuleWarning(
			warnings,
			ModuleWarningCode.IMPORTED_BAKERS_REFERENCE_DROPPED,
			{
				specifier: decl.specifier,
				loc: decl.loc,
			},
		);
	}
	stampUri(debakered, depUri);

	const collisions = checkRenameCollisions(table.values(), claimedIds);
	collisions.forEach((name) => {
		pushWarning(warnings, WarningCode.SCOPE_CONFLICT, {
			varName: name,
			section: depTitle,
			loc: decl.loc,
		});
	});

	// `@use`-level retro-planning (Mechanism B) anchors the section(s)
	// that actually *produce* the bound export(s), not `debakered[0]` —
	// so ALAP's normal backward chaining pulls every earlier section of
	// a multi-section module along with it instead of leaving the
	// producing section stranded near the host's own T-zero.
	if (decl.retroPlanning) {
		const targetIndices = new Set(
			bindings
				.map((b) => dep.exports.get(b.exported)?.sectionIndex)
				.filter((i): i is number => i !== undefined),
		);
		targetIndices.forEach((i) => {
			const target = debakered[i];
			if (!target) return;
			if (target.retroPlanning) {
				pushModuleWarning(
					warnings,
					ModuleWarningCode.RETRO_PLANNING_OVERRIDE_SHADOWED,
					{
						specifier: decl.specifier,
						loc: decl.retroPlanning?.loc ?? decl.loc,
					},
				);
			}
			target.retroPlanning = decl.retroPlanning;
		});
	}

	const origins = dep.sectionOrigins.map((existing) => existing ?? info);

	// Prerequisite fix: without this, module B's own deferred/
	// unresolved imports (it importing C itself) are silently
	// dropped when B is spliced into A — any `&c` reference inside
	// B's spliced sections then has nothing registering it once
	// merged into A. No renaming needed: these names are internal to
	// B and untouched by buildRenameTable/applyRename, which only
	// rewrites B's *exported* names.
	//
	// Stamp `.uri` onto a propagated decl's own `.loc` (with `depUri`
	// — the module it's propagated *from*) when it doesn't already
	// carry one: a decl straight out of the parser never has one, so
	// without this, the MODULE_NOT_FOUND (or similar) warning kitchen
	// raises once this propagated decl reaches the degraded
	// registration path loses its cross-file location — colliding
	// (same code + message) with, and silently discarding via
	// `finalizeComposed`'s dedup, the properly-`uri`'d diagnostic
	// `loadModuleGraph` already raised for the exact same failure.
	const deferred = (dep.ast.imports ?? []).map((d) =>
		d.loc && !d.loc.uri ? { ...d, loc: { ...d.loc, uri: depUri } } : d,
	);

	return { sections: debakered, origins, deferred };
}

/**
 * Composes a loaded `ModuleGraph` into a single flat `RecipeAST` (Phase C/D
 * of the module-imports RFC): every module is visited leaves-first, its own
 * imports spliced into copies of its own sections first (so a module that
 * itself imports something is already fully self-contained by the time
 * it's someone else's import target), measured (yield, mass) exactly once
 * per URI, and finally spliced into whoever imports it — scaled and
 * renamed *per import site*, since the same module can be imported more
 * than once (a diamond dependency) with different bindings and different
 * requested quantities each time.
 *
 * A `--stock`ed import ("stock" mechanism, module-imports RFC redesign)
 * splices nothing at all: zero timeline cost, one synthetic shopping-list
 * leaf sourced from the module's own real composition. A non-stocked import
 * carrying `@use`-level `~{...}` retro-planning gets that clause attached to
 * the section(s) that actually produce its bound export(s), letting ALAP's
 * normal backward chaining pull the whole sub-timeline along with it.
 */
export function composeRecipe(
	graph: ModuleGraph,
	options: ComposeOptions,
): ComposeResult {
	const warnings: Warning[] = [...graph.diagnostics];
	const analyzedCache =
		options.cache ?? new Map<string, AnalyzedCompilationResult>();
	const resolved = new Map<string, Resolved>();
	// Accumulated across *every* uri in `graph.order`, not per-record — a
	// `--stock`ed import declared deep inside a transitively-imported module
	// (A imports B normally, B imports stocked C) has no spliced section to
	// carry its `ModuleInfo`/synthetic ingredient forward through
	// `sectionOrigins` the way an inline splice does, so these three are
	// threaded straight into the final `ComposeResult` instead.
	const syntheticIngredients: Record<string, IngredientData> = {};
	const stockedInfos: ModuleInfo[] = [];
	const usedStock = new Set<string>();

	function getAnalyzed(uri: string): AnalyzedCompilationResult {
		const cached = analyzedCache.get(uri);
		if (cached) return cached;
		const record = resolved.get(uri);
		if (!record)
			throw new Error(
				`@gram-lang/modules: internal error — ${uri} not resolved before measurement`,
			);
		const compiled = compile(record.ast);
		const analyzed = analyze(compiled, options.db, {
			lang: options.lang,
		}).result;
		analyzedCache.set(uri, analyzed);
		return analyzed;
	}

	for (const uri of graph.order) {
		const record = graph.modules.get(uri)!;
		const { sections: ownSections, exports: ownExports } = computeExports(
			record.ast,
		);
		// Walked once per record — every import below checks its own bindings'
		// usage against this same set instead of re-walking `record.ast.children`
		// per binding.
		const referencedNames = collectReferencedNames(record.ast.children);

		let meta = record.ast.meta;
		const deferredImports: DeferredImport[] = [];
		const prepended: SectionAST[] = [];
		const prependedOrigins: (ModuleInfo | undefined)[] = [];
		const insertions: ModuleInsertion[] = [];
		const prependedInsertions: (ModuleInsertion | undefined)[] = [];
		// Scoped to *this* record's own imports, not shared across the whole
		// compose() call: two unrelated modules can each independently import
		// the same dependency under the same local name (e.g. both `b.gram`
		// and `c.gram` doing `@use "./d.gram" as &d`) without colliding —
		// each is renamed again, relative to *its own* local name, the next
		// time it's spliced further up. A collision only actually matters
		// among the bindings *this* record itself is splicing side by side.
		const claimedIds = new Set<string>();

		// Walked in source order over the AST's own imports, not over
		// `record.imports`: an import `loadModuleGraph` refused before resolving
		// it (MODULE_SPECIFIER_INVALID, MODULE_SCHEME_UNSUPPORTED) has no entry
		// there, and skipping it dropped its binding, so every `&binding` in the
		// body cascaded into UNDEFINED_REFERENCE.
		const resolvedUris = new Map(record.imports.map((i) => [i.decl, i.uri]));
		for (const decl of record.ast.imports ?? []) {
			const depUri = resolvedUris.get(decl);
			const dep = depUri === undefined ? undefined : resolved.get(depUri);
			if (!dep || depUri === undefined) {
				// Failed to load (diagnostic already recorded in graph.diagnostics) —
				// keep the decl so kitchen's own §C.4 degraded path registers the
				// binding as a plain intermediate instead of cascading
				// UNDEFINED_REFERENCE for every use of it in this document.
				deferredImports.push(decl);
				continue;
			}

			const depMeta = graph.modules.get(depUri)!.ast.meta;
			const depModuleTitle =
				typeof depMeta.title === "string" ? depMeta.title : null;

			const validBindings: ImportBinding[] = [];
			for (const binding of decl.bindings) {
				if (dep.exports.has(binding.exported)) {
					validBindings.push(binding);
				} else {
					const available = [...dep.exports.keys()].filter(
						(k) => k !== "default",
					);
					// `dep.ast.children` is always the already-grouped `SectionAST[]`
					// `computeExports`/`ownSections` produced for this record (never
					// a raw, ungrouped `RecipeAST.children`) — see `computeExports`'s
					// own doc comment. A name that shows up here but not in
					// `dep.exports` is a step-level (private) `->&`, or a
					// section-level one that exists but wasn't singled out as
					// `default` — either way, it's a re-export the module never
					// opted into, not a typo, so skip the fuzzy-suggestion noise.
					const internal = collectIntermediateNames(
						dep.ast.children as SectionAST[],
					).has(binding.exported);
					pushModuleWarning(
						warnings,
						ModuleWarningCode.MODULE_EXPORT_NOT_FOUND,
						{
							specifier: decl.specifier,
							exported: binding.exported,
							available,
							suggestion: internal
								? undefined
								: fuzzySuggest(binding.exported, available),
							internal,
							loc: decl.loc,
						},
					);
				}
			}
			if (validBindings.length === 0) continue;

			const depAnalyzed = getAnalyzed(depUri);
			const factor = computeScaleFactor(
				record.ast.children,
				decl,
				dep.exports,
				depAnalyzed,
				{ lang: options.lang },
				warnings,
			);

			validBindings.forEach((binding) => {
				if (!referencedNames.has(binding.local)) {
					pushModuleWarning(warnings, ModuleWarningCode.UNUSED_IMPORT, {
						local: binding.local,
						specifier: decl.specifier,
						loc: decl.loc,
					});
				}
			});

			const isStocked = options.stock?.has(depUri) ?? false;

			const info: ModuleInfo = {
				binding: validBindings[0]!.local,
				uri: depUri,
				title: depModuleTitle,
				meta: depMeta,
				scaleFactor: factor,
				mode: isStocked ? "stocked" : "inline",
			};

			const site: ImportSite = {
				decl,
				dep,
				depUri,
				depTitle: depModuleTitle,
				bindings: validBindings,
				warnings,
			};
			if (isStocked) {
				usedStock.add(depUri);
				const stocked = synthesizeStockedImport(site, depAnalyzed, options.db);
				deferredImports.push(stocked.deferred);
				Object.assign(syntheticIngredients, stocked.synthetic);
				stockedInfos.push(info);
				insertions.push(insertionOf(undefined, info, validBindings).node);
			} else {
				const inline = spliceInlineImport(site, factor, info, claimedIds);
				prepended.push(...inline.sections);
				prependedOrigins.push(...inline.origins);
				deferredImports.push(...inline.deferred);
				const { node, copies } = insertionOf(dep, info, validBindings);
				insertions.push(node);
				prependedInsertions.push(
					...dep.sectionInsertions.map((n) => (n ? copies.get(n) : node)),
				);
			}

			meta = mergeDensities(
				meta,
				info.meta,
				decl.specifier,
				decl.loc,
				warnings,
			);
			warnModuleFrontmatter(
				info.meta,
				graph.modules.get(depUri)?.ast.unreadFrontmatter,
				decl,
				uri,
				warnings,
			);
		}

		const offset = prepended.length;
		const shiftedExports = new Map(
			[...ownExports].map(([k, v]) => [
				k,
				{ ...v, sectionIndex: v.sectionIndex + offset },
			]),
		);

		const composedAst: RecipeAST = {
			...record.ast,
			meta,
			imports: deferredImports,
			children: [...prepended, ...ownSections],
		};
		const sectionOrigins = [
			...prependedOrigins,
			...ownSections.map(() => undefined),
		];

		resolved.set(uri, {
			ast: composedAst,
			exports: shiftedExports,
			sectionOrigins,
			insertions,
			sectionInsertions: [
				...prependedInsertions,
				...ownSections.map(() => undefined),
			],
		});
	}

	const entry = resolved.get(graph.entry);
	if (!entry) {
		return {
			ast: { type: ASTNodeType.Recipe, meta: {}, imports: [], children: [] },
			warnings,
			modules: [],
			sectionOrigins: [],
			insertions: [],
			sectionInsertions: [],
			syntheticIngredients: {},
			usedStock: new Set(),
		};
	}

	const modulesByUri = new Map<string, ModuleInfo>();
	entry.sectionOrigins.forEach((origin) => {
		if (origin) modulesByUri.set(origin.uri, origin);
	});
	// Stocked imports never touch `sectionOrigins` (no spliced section to tag)
	// — seeded separately so they still surface in `ComposeResult.modules`
	// (and any renderer badge that reads it), including ones nested deep
	// inside a transitively-imported module.
	stockedInfos.forEach((info) => {
		modulesByUri.set(info.uri, info);
	});

	return {
		ast: entry.ast,
		warnings,
		modules: [...modulesByUri.values()],
		sectionOrigins: entry.sectionOrigins,
		insertions: entry.insertions,
		sectionInsertions: entry.sectionInsertions,
		syntheticIngredients,
		usedStock,
	};
}

/**
 * Glue between `composeRecipe`'s output and `compile()`'s: attaches
 * `CompilationResult.modules` and tags each spliced section's
 * `ProcessedSection.module`, matched back to `compose.sectionOrigins` by
 * position — `compile()` preserves section order 1:1 from `ast.children`,
 * so index alignment is reliable even though the compiled shape carries no
 * location info of its own to correlate by.
 */
export function finalizeComposed(
	compiled: CompilationResult,
	compose: Pick<ComposeResult, "modules" | "sectionOrigins" | "warnings">,
): ComposedCompilationResult {
	const sections: ComposedSection[] = compiled.sections.map((section, i) => {
		const origin = compose.sectionOrigins[i];
		return origin
			? {
					...section,
					module: {
						binding: origin.binding,
						uri: origin.uri,
						title: origin.title,
						mode: origin.mode,
					},
				}
			: section;
	});
	// A module that fails to resolve is deliberately still kept on the
	// composed AST's own `imports` (so kitchen's §C.4 degraded path
	// registers the binding and the document keeps compiling) -- which
	// means the *same* MODULE_NOT_FOUND can legitimately be raised twice,
	// once here (graph loading) and once by compile() itself. Deduped by
	// (code, message): a warning's message is a deterministic function of
	// its payload (see warningTemplates), so two entries with the same code
	// and message are the same underlying problem, not two different ones.
	const seen = new Set<string>();
	const warnings = [...compiled.warnings, ...compose.warnings].filter((w) => {
		const key = `${w.code} ${w.message}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});

	return {
		...compiled,
		sections,
		// Omitted (not an empty array) when nothing was actually composed —
		// compile() itself never sets this field, so a no-import document
		// must come out byte-identical to the pre-modules pipeline output
		// (the conformance corpus's whole premise).
		...(compose.modules.length > 0 ? { modules: compose.modules } : {}),
		warnings,
	};
}
