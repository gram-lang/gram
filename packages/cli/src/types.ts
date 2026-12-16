import type {
	IngredientData,
	Macros,
	AnalyzedCompilationResult,
} from "@gram-lang/analyzer";
import type { CategoryKey } from "@gram-lang/i18n";
import type { RecipeSettings } from "@gram-lang/renderer";
import type {
	LintDiagnostic,
	LintRelated,
	LintSeverity,
} from "@gram-lang/modules/lint";
import { z } from "zod";

/**
 * Where a diagnostic is, for a reader: lines and columns from 1 (the
 * `file:line:col` of compilers, which editors open), columns counted in
 * UTF-16 code units like `loc`.
 */
export interface CheckPosition {
	line: number;
	col: number;
	endLine: number;
	endCol: number;
}

/** A `related` place (the cause, in a `@use` dependency), located. */
export interface CheckRelated extends LintRelated, Partial<CheckPosition> {
	/** The dependency, as an absolute path. */
	file: string;
}

/** One `LintDiagnostic` of a checked file, located. */
export interface CheckDiagnostic
	extends Omit<LintDiagnostic, "related">,
		Partial<CheckPosition> {
	/** The checked file, as an absolute path. */
	file: string;
	/**
	 * What it counts as for the exit code: its severity, which `--strict`
	 * turns into `error` unless it is a `hint`.
	 */
	level: LintSeverity;
	related?: CheckRelated[];
}

export interface CheckResult {
	/** The checked files, absolute, in the order they were given. */
	files: string[];
	/** Every file's diagnostics, file by file, each file's in text order. */
	diagnostics: CheckDiagnostic[];
	hasErrors: boolean;
	fileCount: number;
	/**
	 * With `--fix`, how many fixes were applied to each file, by its absolute
	 * path (0 for a file left as it was); absent without `--fix`.
	 */
	fixed?: Map<string, number>;
	/**
	 * With `--fix`, the files whose fixes could not be written (read-only,
	 * removed meanwhile…), by absolute path, with why: they are reported
	 * with the diagnostics they had before any fix, and none counted fixed.
	 */
	writeErrors?: { file: string; message: string }[];
	/** The `--stock` entries some `@use` of the checked files matched. */
	usedStock: Set<string>;
}

export interface BuildResult {
	slug: string;
	file: string;
	data: object;
	usedStock: Set<string>;
}

// --- Phase 2 types ---

export interface FuzzyMatch {
	newId: string;
	existingId: string;
	score: number;
}

// A composite child (e.g. `juice` from `@juice<@lemon`) whose id was seen
// attached to more than one distinct parent across the synced files (e.g.
// `@juice<@orange` elsewhere). Both usages would collapse onto the same
// `ingredients.yaml` entry despite being physically different substances.
export interface CompositeConflict {
	id: string;
	name: string;
	parents: string[];
}

export interface DbSyncOptions {
	dryRun?: boolean;
	dbPathOverride?: string;
}

export interface DbSyncAnalysis {
	dbPath: string;
	allIds: Map<string, string>;
	exactMatches: string[];
	fuzzyMatches: FuzzyMatch[];
	genuinelyNew: string[];
	compositeConflicts: CompositeConflict[];
}

export interface DbSyncResult {
	dbPath: string;
	totalFound: number;
	newIngredients: string[];
	aliasedIngredients: string[];
	existingIngredients: string[];
}

type LintIssueType = "plural" | "duplicate";

export interface LintIssue {
	type: LintIssueType;
	ids: string[];
	suggestion: { keepId: string; aliasIds: string[] };
	hasNutritionConflict: boolean;
}

export interface LintResult {
	dbPath: string;
	issues: LintIssue[];
}

export interface LintOptions {
	report?: boolean;
	dbPathOverride?: string;
}

export interface LintDecision {
	issueIndex: number;
	action: "apply" | "skip";
	keepId?: string;
	keepNutrition?: "keep" | "source";
}

export interface DbIssue {
	level: "error" | "warning";
	category: string;
	ingredient?: string;
	message: string;
}

export interface DbValidateResult {
	dbPath: string;
	ingredientCount: number;
	issues: DbIssue[];
	hasErrors: boolean;
}

/**
 * An amount on the shopping list as numbers, for a script to read: `amount`
 * a plain number (the middle of a range), `unit` canonical (`tbsp` for
 * `tablespoons` or `c. à s.`), `null` for a count.
 */
export interface ShoppingAmount {
	amount: number;
	unit: string | null;
	/** The bounds of a range (`13-14 tbsp`); absent otherwise. */
	range?: { min: number; max: number };
}

export interface ShoppingEntry {
	id: string;
	name: string;
	/** The amount as a reader sees it (`2 cup + 3 tbsp`, `3,9 kg`, `-`). */
	displayQty: string;
	/** The total as a number; `null` with no number, or units that do not add up (see `parts`). */
	amount: number | null;
	unit: string | null;
	range?: { min: number; max: number };
	/** The amounts listed apart when their units do not add up (`1 1/2 cups + 70 g`). */
	parts?: ShoppingAmount[];
	/** What could not be turned into a number (`(2% of dough ❓)`): not counted in `amount`. */
	unresolved?: string[];
	isEstimate: boolean;
	recipes: string[];
	category: string;
	cannotAggregate: boolean;
}

export interface ShopResult {
	items: ShoppingEntry[];
	byCategory: Map<string, ShoppingEntry[]>;
	warnings: string[];
	recipeCount: number;
	usedStock: Set<string>;
}

export interface ImportResult {
	gramContent: string;
	title: string;
	ingredientCount: number;
	stepCount: number;
	parseWarnings: string[];
	/** Error-severity problems still present after the AI repair loop gave up. */
	unresolvedErrors: string[];
	/** Ingredients written into the file that the compiler never registered — content was swallowed. */
	lostIngredients: string[];
	/** What the analyzer could not resolve against the database. Informational: not the AI's fault, and not worth a retry. */
	analysisGaps: string[];
	/**
	 * Ingredients left without a quantity anywhere, at the line they first
	 * appear on. Never an error — `@salt{}` is idiomatic — but on an import the
	 * count is the best available measure of how much is still to fill in.
	 */
	unquantified: { name: string; line: number }[];
}

export interface EnrichEntry {
	id: string;
	name: string;
	density?: number;
	unit_weight?: number;
	nutrition?: Macros;
	// A stable key persisted as data (e.g. "vegetables"), never a translated
	// display label — see
	// @gram-lang/i18n's categories.ts for why.
	category?: CategoryKey;
	tagSuggestions: string[];
}

// "Was the database actually written?" used to be a guess the UI made from
// `!dryRun` — a missing/unreadable file
// or an unexpected YAML root silently skipped the write while `enriched`
// stayed populated, so the UI reported "Updated <path> (N enriched)" against
// an unchanged file. This is now a typed fact `applyEnrichDecisions` reports
// directly; `renderEnrichResult` can only claim "Updated" by reading it.
export type EnrichWriteResult =
	| { written: true; path: string; count: number }
	| { written: false; reason: string };

export interface EnrichResult {
	dbPath: string;
	totalIncomplete: number;
	enriched: EnrichEntry[];
	skipped: string[];
	failed: string[];
}

export interface EnrichOptions {
	ingredient?: string;
	field?: "density" | "nutrition" | "tags" | "category" | "all";
	dbPathOverride?: string;
	onBatchDone?: (
		done: number,
		total: number,
		enriched: string[],
		failed: string[],
	) => void;
}

// String ouverte plutôt qu'un booléen llm/user : c'est le point d'extension
// pour une source externe plus tard (openfoodfacts, …) sans redesign.
export type EnrichSource = "llm" | "user"; // extensible plus tard: | "openfoodfacts"

// "accept" et "edit" ont été fusionnés : au niveau du type, les deux
// signifient juste "write" avec des valeurs finales (identiques ou non à
// celles de l'IA). La provenance ne se déduit plus de l'action choisie dans
// le prompt mais d'une comparaison valeur par valeur, faite dans
// applyEnrichDecisions — corrige le bug d'une action "edit" au niveau du
// bloc qui effaçait la provenance IA d'un sous-champ non modifié.
export interface EnrichFieldGroupDecision {
	action: "write" | "skip";
	density?: number;
	unit_weight?: number;
	nutrition?: EnrichEntry["nutrition"];
}

export interface EnrichDecision {
	// Index dans EnrichResult.enriched. applyEnrichDecisions itère sur
	// `decisions` et remonte à l'entrée via cet index — donc une entrée sans
	// décision n'est jamais visitée, donc jamais écrite.
	entryIndex: number;
	physical: EnrichFieldGroupDecision | null;
	nutrition: EnrichFieldGroupDecision | null;
	// `null` = l'entrée n'avait rien de ce groupe à revoir (pas "skip")
}

// Validates `.gram/config.yaml` / `~/.config/gram/config.yaml` at load time (audit
// Phase 3/Chantier 5) — these files can be shared/committed in a team repo, so a
// malformed field should fail with a clear message instead of surfacing as a
// confusing crash somewhere deep in the pipeline.
// The provider list lives here rather than in `core/ai.ts` so that validating a
// `--provider` flag or a config file costs nothing: `core/ai.ts` pulls in all
// four @ai-sdk packages at import time, and every command loads `types.ts`.
export const AI_PROVIDERS = [
	"google",
	"openai",
	"anthropic",
	"ollama",
] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const GramConfigFileSchema = z.object({
	version: z.number().optional(),
	database: z.string().optional(),
	language: z.string().optional(),
	/**
	 * The IANA time zone of the project's kitchen (`Europe/Paris`): the default of
	 * `gram plan --tz`. Deliberately not checked here: a typo must not stop
	 * `gram view` or `gram build`, only the command that needs a zone.
	 */
	timezone: z.string().optional(),
	/**
	 * The times of day `gram plan --find` tries a serving time at, "12:30" and
	 * "20:00" by default. Like `timezone`, only checked by the command that uses it.
	 */
	mealTimes: z.array(z.string()).optional(),
	/**
	 * When the cook is available, the default of `gram plan --available`: one
	 * entry ("08:00-22:00") or a list of them ("fri=18:00-22:00",
	 * "2026-10-09=none"), in the syntax of the flag. Like `timezone`, only
	 * checked by the command that uses it, so a typo never stops the others.
	 */
	availability: z.unknown().optional(),
	/**
	 * How the run sheet writes the times of day: `12h`, `24h`, or `auto` (the
	 * region of this machine's locale), the default of `--clock`. Like
	 * `timezone`, only checked by the commands that write a run sheet.
	 */
	clock: z.unknown().optional(),
	/**
	 * The unit the temperatures are shown in: `source` (as written),
	 * `celsius` or `fahrenheit`, the default of `--temperature-unit`. Like
	 * `clock`, only checked by the commands that show a recipe. Since 1.7.0.
	 */
	temperatureUnit: z.unknown().optional(),
	/** Set to `false` to disable the passive "update available" notice printed after a command finishes. */
	updateCheck: z.boolean().optional(),
	/**
	 * `lint: { rules: { CODE: off | hint | info | warning } }`, read by
	 * `gram check` from each file's own project, as the language server reads
	 * it (`parseLintConfig`, which drops what it does not understand), so a
	 * typo never stops another command.
	 */
	lint: z.unknown().optional(),
	/** Named `@use` specifier aliases (module-imports RFC §B.1/§F.1): `paths: { bases: "./shared/bases" }` lets `@use "@bases/pate.gram"` resolve to `<projectRoot>/shared/bases/pate.gram`. The bare `@/` prefix (project root itself) needs no entry here. */
	paths: z.record(z.string(), z.string()).optional(),
	ai: z
		.object({
			provider: z.enum(AI_PROVIDERS).optional(),
			model: z.string().optional(),
			apiKey: z.string().optional(),
			baseUrl: z.string().optional(),
		})
		.optional(),
});

export type GramConfig = z.infer<typeof GramConfigFileSchema> & {
	/** Absolute path to the project root (.gram/ directory ancestor). Set by loadConfig() — never present in the on-disk config.yaml file. */
	projectRoot?: string;
};

/**
 * Options shared by every pipeline entry point that resolves `@use`
 * specifiers: named aliases from `.gram/config.yaml`'s `paths:`, and the
 * per-run "stock" set of already-resolved module URIs (see
 * `core/stock.ts`'s `resolveStockSet`) — a CLI flag, deliberately never
 * persisted to `.gram/config.yaml`.
 */
export interface ModuleResolutionOptions {
	/** Named `@use` specifier aliases (from `.gram/config.yaml`'s `paths:`), threaded to the `ModuleHost` that resolves `@alias/...` specifiers. */
	paths?: Record<string, string>;
	/**
	 * `@`-prefixed/relative specifiers, already resolved to module URIs (see
	 * `core/stock.ts`'s `resolveStockSet`), the reader already has on hand
	 * for this particular build/shop invocation ("stock" mechanism) — a
	 * per-run CLI flag, deliberately never persisted to `.gram/config.yaml`.
	 */
	stock?: Set<string>;
}

export interface PipelineOptions extends ModuleResolutionOptions {
	db?: Record<string, IngredientData> | null;
	skipAnalyzer?: boolean;
	scaleFactor?: number;
	bakersReference?: string;
	bakersMathOnly?: boolean;
	/** What the analyzer computes (baker's percentages, grams, preparation losses, nutrition). Default: everything, as the engine. */
	recipe?: RecipeSettings;
	/**
	 * The recipe language when the file's frontmatter has no `language:`,
	 * usually the project's (`.gram/config.yaml`): a fallback, never an
	 * override, so a recipe that declares its language keeps it. Read by
	 * `composeRecipe` and `analyze()` (unit aliases, conversions), never by
	 * the views, whose words follow the reader.
	 */
	lang?: string;
	/**
	 * Shared module-yield measurement cache (module-imports RFC §F.1), keyed
	 * by module URI. Pass the *same* Map across a batch of `runPipeline`
	 * calls (see `services/builder.ts`) so a base imported by many recipes
	 * is compiled+analyzed once, not once per importer. Omitted for a
	 * single-file call — `composeRecipe` creates its own throwaway Map.
	 */
	moduleCache?: Map<string, AnalyzedCompilationResult>;
	/**
	 * The entry file's text, read in place of the file on disk (its `@use`
	 * imports are still read from disk): `gram check --fix` lints the text
	 * it fixed between two passes, and writes the file once, at the end.
	 */
	entryText?: string;
}

export interface CheckOptions extends ModuleResolutionOptions {
	db?: Record<string, IngredientData> | null;
	strict?: boolean;
	/** Apply the preferred fixes to each file (`gram check --fix`). */
	fix?: boolean;
	/** The passes `fix` makes at most on one file. Default: `FIX_MAX_PASSES`. */
	maxFixPasses?: number;
}

export interface BuildOptions extends ModuleResolutionOptions {
	db?: Record<string, IngredientData> | null;
	/** What the analyzer computes. Default: everything, as the engine. */
	recipe?: RecipeSettings;
	pretty?: boolean;
	scaleFactor?: number;
	lang?: string;
	/** The JSON format written: 1 (stable, default) or 2 (experimental). */
	format?: BuildFormat;
}

/** The JSON formats `gram build --format` writes, the stable one first. */
export const BUILD_FORMATS = ["1", "2"] as const;
export type BuildFormat = (typeof BUILD_FORMATS)[number];
