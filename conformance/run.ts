#!/usr/bin/env bun
/**
 * Conformance runner. For every case in cases/<name>/, runs the reference
 * pipeline (getAST -> compile -> analyze) or captures the thrown parse error,
 * and compares the result against the golden JSON files checked into the
 * case directory. Any implementation of the Gram pipeline — this one or a
 * future Rust port — must produce byte-identical goldens to be conformant.
 *
 * A case may import other `.gram` files (`@use`) — `input.gram` stays the
 * one entry point golden-tested, but its siblings within the case directory
 * are resolvable, through a host confined to (and URI'd relative to) the
 * case directory itself, never an absolute filesystem path — so goldens
 * stay portable across machines (module-imports RFC, Phase F.1).
 *
 * Usage:
 *   bun run run.ts             # verify all cases against their goldens
 *   bun run run.ts --update    # (re)write goldens from the current pipeline
 *   bun run run.ts 004         # only run cases whose dirname contains "004"
 *   bun run run.ts --strict-prose  # also compare error.json's `message`
 *
 * An error.json is compared on its portable fields (`offset`, `expected`,
 * `code`, `file`); its `message` is indicative, since another
 * implementation need not word it the same way. A differing message is
 * reported as a note, and fails the case only under --strict-prose.
 *
 * Every compiled and analyzed result is also validated against the JSON
 * Schema of schema/ (generated from the types, see schema/generate.ts),
 * `generator` included. A result outside the schema fails its case, and is
 * never written as a golden, --update included.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as posix from "node:path/posix";
import { fileURLToPath } from "node:url";
import Ajv2020, {
	type ErrorObject,
	type ValidateFunction,
} from "ajv/dist/2020";
import {
	analyze,
	validateIngredientDatabase,
	type AnalyzerOptions,
	type IngredientData,
} from "@gram-lang/analyzer";
import {
	compile,
	resolveScaleFactor,
	ScaleError,
	type CompilerOptions,
} from "@gram-lang/kitchen";
import { GramParseError, getAST } from "@gram-lang/parser";
import {
	loadModuleGraph,
	composeRecipe,
	finalizeComposed,
	type ModuleHost,
} from "@gram-lang/modules";

const HERE = dirname(fileURLToPath(import.meta.url));
const CASES_DIR = join(HERE, "cases");
const ENTRY_URI = "input.gram";

const args = process.argv.slice(2);
const update = args.includes("--update");
const strictProse = args.includes("--strict-prose");
const onlyFailures =
	args.includes("--only-failures") ||
	args.includes("-q") ||
	args.includes("--quiet");
const filters = args.filter(
	(a) =>
		![
			"--update",
			"--strict-prose",
			"--only-failures",
			"-q",
			"--quiet",
		].includes(a),
);

const ajv = new Ajv2020({ strict: true, allErrors: true, verbose: true });

interface Validator {
	validate: ValidateFunction;
	/** Each `type` / `id` property schema, to the object schema (the kind) it belongs to. */
	kindOf: Map<object, object>;
}

function loadSchema(file: string): Validator {
	const schema = JSON.parse(
		readFileSync(join(HERE, "schema", file), "utf-8"),
	) as object;
	const kindOf = new Map<object, object>();
	const walk = (node: unknown): void => {
		if (node === null || typeof node !== "object") return;
		const properties = (node as { properties?: Record<string, unknown> })
			.properties;
		for (const key of ["type", "id"]) {
			const property = properties?.[key];
			if (property && typeof property === "object") kindOf.set(property, node);
		}
		for (const child of Object.values(node)) walk(child);
	};
	walk(schema);
	return { validate: ajv.compile(schema), kindOf };
}
const compiledSchema = loadSchema("compiled.schema.json");
const analyzedSchema = loadSchema("analyzed.schema.json");

/** At most this many schema errors are listed per golden. */
const MAX_SCHEMA_ERRORS = 5;

/**
 * The schema errors of one result, readable. A token or a mention is an
 * `anyOf` of its kinds, and Ajv reports why each kind failed. A kind is set
 * aside when its discriminant differs (`type`, or `id` for an alternative)
 * or the value is not even of its JSON type; its errors are left out, and
 * so are the `anyOf` summaries. A union with nothing left inside it matches
 * none of its kinds (an unknown `type`, say): it gets one line.
 */
function schemaErrors(
	{ validate, kindOf }: Validator,
	value: unknown,
): string[] {
	if (validate(value)) return [];
	const errors = validate.errors ?? [];
	const unionAt = new Set(
		errors.filter((e) => e.keyword === "anyOf").map((e) => e.instancePath),
	);
	const discriminant = (e: ErrorObject) =>
		["const", "not", "enum"].includes(e.keyword) &&
		/\/(type|id)$/.test(e.instancePath);
	const setAside = new Set<object>();
	for (const e of errors) {
		// A discriminant that differs, one that is missing, or a value not
		// even of the kind's JSON type (an object against `string`).
		const missingDiscriminant =
			e.keyword === "required" &&
			["type", "id"].includes(String(e.params.missingProperty));
		const kind = discriminant(e)
			? kindOf.get(e.parentSchema as object)
			: unionAt.has(e.instancePath) &&
					(e.keyword === "type" || missingDiscriminant)
				? (e.parentSchema as object)
				: undefined;
		if (kind) setAside.add(kind);
	}
	const kept = errors.filter(
		(e) =>
			e.keyword !== "anyOf" &&
			!setAside.has(e.parentSchema as object) &&
			!(
				discriminant(e) &&
				setAside.has(kindOf.get(e.parentSchema as object) ?? {})
			),
	);
	const lines: string[] = [];
	// Deepest first: a union that matches no kind explains its ancestors.
	const explained = kept.map((e) => e.instancePath);
	const unions = errors
		.filter((e) => e.keyword === "anyOf")
		.sort((a, b) => b.instancePath.length - a.instancePath.length);
	for (const union of unions) {
		const path = union.instancePath;
		const inside = explained.some(
			(p) => p === path || p.startsWith(`${path}/`),
		);
		if (inside) continue;
		explained.push(path);
		const data = union.data as { type?: unknown } | null;
		const type =
			data && typeof data === "object" && "type" in data
				? ` (type: ${JSON.stringify(data.type)})`
				: "";
		lines.push(`${path || "/"} matches none of its kinds${type}`);
	}
	lines.push(...kept.map(describeSchemaError));
	const unique = [...new Set(lines)];
	return unique.length > MAX_SCHEMA_ERRORS
		? [
				...unique.slice(0, MAX_SCHEMA_ERRORS),
				`… and ${unique.length - MAX_SCHEMA_ERRORS} more`,
			]
		: unique;
}

function describeSchemaError(e: ErrorObject): string {
	const extra =
		"additionalProperty" in e.params ? ` (${e.params.additionalProperty})` : "";
	return `${e.instancePath || "/"} ${e.message}${extra}`;
}

function toJSON(value: unknown): string {
	return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * Drops the `generator` field (`@gram-lang/kitchen@<version>`) from a
 * compiled/analyzed result before it is written or compared: it changes on
 * every release, and a golden that embedded it would fail on each one for no
 * behavioral reason. Every other field stays locked in.
 */
function withoutGenerator<T extends object>(result: T): Omit<T, "generator"> {
	const { generator: _generator, ...rest } = result as T & {
		generator?: string;
	};
	return rest;
}

interface CaseOptions {
	compilerOptions?: CompilerOptions;
	scaleTarget?: { id: string; qty: number; unit?: string | null };
	analyzerOptions?: AnalyzerOptions;
	// "stock" mechanism (module-imports RFC, stock/retro-planning redesign):
	// specifiers resolved the same way CLI/LSP resolve `--stock`, against the
	// case host — see resolveCaseStock below.
	composeOptions?: { stock?: string[] };
}

/** Resolves `composeOptions.stock` specifiers the same way `@gram-lang/cli`'s `resolveStockSet` does, but against the case host instead of a real filesystem. */
function resolveCaseStock(
	host: ModuleHost,
	specifiers: string[] | undefined,
): Set<string> | undefined {
	if (!specifiers) return undefined;
	return new Set(specifiers.map((s) => host.resolve(s, ENTRY_URI)));
}

// Optional per-case input, read *before* the pipeline's try/catch: a
// malformed fixture is a broken case definition, not a golden mismatch, so
// it must throw loudly rather than get silently recorded as an error.json.
function loadCaseOptions(caseDir: string): CaseOptions {
	const path = join(caseDir, "options.json");
	if (!existsSync(path)) return {};
	return JSON.parse(readFileSync(path, "utf-8"));
}

function loadCaseDatabase(caseDir: string): Record<string, IngredientData> {
	const path = join(caseDir, "database.json");
	if (!existsSync(path)) return {};
	const raw = JSON.parse(readFileSync(path, "utf-8"));
	const { data, rejected } = validateIngredientDatabase(raw);
	if (rejected.length > 0) {
		throw new Error(`${path} has invalid entries: ${JSON.stringify(rejected)}`);
	}
	return data;
}

/**
 * Resolves `@use` specifiers relative to the *case directory*, never an
 * absolute filesystem path — a golden JSON embedding this machine's repo
 * path would break the moment another machine (or CI) ran the same case.
 * URIs are POSIX-style relative paths like "bases/pate.gram", confined to
 * the case directory the same way the CLI host confines to the project
 * root.
 */
function createCaseHost(caseDir: string): ModuleHost {
	return {
		resolve(specifier: string, fromUri: string): string {
			// "@/rest.gram" resolves against the case directory itself — the
			// same role `projectRoot` plays for the CLI host (module-imports
			// RFC §B.1). Named "@alias/" paths aren't exercised here: that
			// aliasing is CLI config (`.gram/config.yaml`'s `paths:`), not a
			// pipeline-level concept a conformance case needs to pin down.
			const base = specifier.startsWith("@/")
				? specifier.slice(2)
				: posix.join(posix.dirname(fromUri), specifier);
			const resolved = posix.normalize(base);
			if (resolved.startsWith("..")) {
				throw new Error(`"${specifier}" resolves outside the case directory.`);
			}
			return resolved;
		},
		read(uri: string): string {
			return readFileSync(join(caseDir, uri), "utf-8");
		},
	};
}

function writeOrCompare(
	path: string,
	actual: string,
	diffs: string[],
	label: string,
): void {
	if (update || !existsSync(path)) {
		writeFileSync(path, actual);
		return;
	}
	const expected = readFileSync(path, "utf-8");
	if (expected !== actual) {
		diffs.push(`${label} does not match golden (${path})`);
	}
}

/**
 * A compiled or analyzed result: validated against its schema before
 * `generator` is dropped, then written or compared like any golden. One
 * outside the schema is reported and never written (not even under
 * --update, nor as a missing golden), so the corpus cannot drift from it.
 */
function writeOrCompareResult(
	path: string,
	result: { generator: string },
	schema: Validator,
	diffs: string[],
	label: string,
): void {
	const errors = schemaErrors(schema, result);
	for (const error of errors) diffs.push(`${label}: schema: ${error}`);
	if (errors.length > 0 && (update || !existsSync(path))) return;
	writeOrCompare(path, toJSON(withoutGenerator(result)), diffs, label);
}

interface ErrorInfo {
	message: string;
	offset: number | null;
	expected: string | null;
	code: string | null;
	file: string | null;
}

/**
 * The fields of error.json every implementation must reproduce. `message` is
 * left out: it is prose (an implementation is free to word it its own way),
 * compared only under --strict-prose.
 */
const PORTABLE_ERROR_FIELDS = ["offset", "expected", "code", "file"] as const;

function compareError(
	path: string,
	actual: ErrorInfo,
	diffs: string[],
	notes: string[],
): void {
	if (update || !existsSync(path) || strictProse) {
		writeOrCompare(path, toJSON(actual), diffs, "error.json");
		return;
	}
	const golden = JSON.parse(readFileSync(path, "utf-8")) as ErrorInfo;
	for (const field of PORTABLE_ERROR_FIELDS) {
		if (golden[field] !== actual[field]) {
			diffs.push(
				`error.json: ${field} is ${JSON.stringify(actual[field])}, golden has ${JSON.stringify(golden[field])} (${path})`,
			);
		}
	}
	if (golden.message !== actual.message) {
		notes.push("error.json: message differs from golden (indicative)");
	}
}

async function runCase(
	name: string,
): Promise<{ ok: boolean; diffs: string[]; notes: string[] }> {
	const caseDir = join(CASES_DIR, name);
	const source = readFileSync(join(caseDir, ENTRY_URI), "utf-8");
	const errorGoldenPath = join(caseDir, "error.json");
	const diffs: string[] = [];
	const notes: string[] = [];

	const caseOptions = loadCaseOptions(caseDir);
	// Empty by default: exercises the deterministic "no data available" path
	// (missing mass, no nutrition) common to every case that doesn't opt into
	// a database.json fixture.
	const database = loadCaseDatabase(caseDir);

	try {
		// ast.json stays getAST(input.gram) alone — a pure, single-file
		// operation, and the one golden every case has regardless of whether
		// it imports anything. Composition happens only for compiled/analyzed.
		const ast = getAST(source);

		const host = createCaseHost(caseDir);
		const graph = await loadModuleGraph(ENTRY_URI, host);
		const stock = resolveCaseStock(host, caseOptions.composeOptions?.stock);
		const composed = composeRecipe(graph, { db: database, stock });

		let compiled = compile(composed.ast, caseOptions.compilerOptions);

		if (caseOptions.scaleTarget) {
			const resolution = resolveScaleFactor(compile(composed.ast), {
				type: "target",
				id: caseOptions.scaleTarget.id,
				qty: caseOptions.scaleTarget.qty,
				unit: caseOptions.scaleTarget.unit ?? null,
			});
			compiled = compile(composed.ast, { scaleFactor: resolution.factor });
		}

		compiled = finalizeComposed(compiled, composed);

		// Mirrors `@gram-lang/cli`'s `runPipeline` — a stocked import's
		// synthetic per-recipe nutrition profile is merged in fresh each call,
		// never mutating the case's own `database`.
		const { result: analyzed } = analyze(
			compiled,
			{ ...database, ...composed.syntheticIngredients },
			caseOptions.analyzerOptions,
		);

		// The pipeline ran end-to-end without throwing: only now do we know this
		// is a "success" case, so only now do we write its goldens. Deferring
		// this until the whole pipeline completes keeps a case that throws
		// partway through (a parse error, or a scale error thrown after a
		// successful parse) from leaving a stray ast.json/compiled.json behind —
		// an error case has *only* error.json, per the case-directory contract.
		if (!update && existsSync(errorGoldenPath)) {
			diffs.push(
				"expected a thrown error (error.json is present) but the pipeline completed successfully",
			);
		}

		writeOrCompare(join(caseDir, "ast.json"), toJSON(ast), diffs, "ast.json");
		writeOrCompareResult(
			join(caseDir, "compiled.json"),
			compiled,
			compiledSchema,
			diffs,
			"compiled.json",
		);
		writeOrCompareResult(
			join(caseDir, "analyzed.json"),
			analyzed,
			analyzedSchema,
			diffs,
			"analyzed.json",
		);
	} catch (e) {
		const info: ErrorInfo = {
			message: e instanceof Error ? e.message : String(e),
			offset: e instanceof GramParseError ? e.offset : null,
			expected: e instanceof GramParseError ? e.expected : null,
			code: e instanceof ScaleError ? e.code : null,
			// Always present (never omitted) so error.json keeps one shape
			// across every case — null except when a thrown error can be
			// attributed to a specific module file rather than the entry.
			file: null,
		};
		compareError(errorGoldenPath, info, diffs, notes);
	}

	return { ok: diffs.length === 0, diffs, notes };
}

const allCases = readdirSync(CASES_DIR, { withFileTypes: true })
	.filter((d) => d.isDirectory())
	.map((d) => d.name)
	.sort();

const cases = filters.length
	? allCases.filter((name) => filters.some((f) => name.includes(f)))
	: allCases;

if (cases.length === 0) {
	console.error(`No case matches filter(s): ${filters.join(", ")}`);
	process.exit(1);
}

let failed = 0;
for (const name of cases) {
	const { ok, diffs, notes } = await runCase(name);
	if (ok) {
		if (!onlyFailures || notes.length > 0) console.log(`  ok    ${name}`);
	} else {
		failed++;
		console.log(`  FAIL  ${name}`);
		for (const d of diffs) console.log(`          - ${d}`);
	}
	for (const n of notes) console.log(`          note: ${n}`);
}

const verb = update ? "updated" : "checked";
console.log(`\n${cases.length - failed}/${cases.length} cases ${verb}.`);

if (failed > 0) {
	// Under --update, a case fails only when its result is outside the JSON
	// Schema: that golden was not written, and the run must not pass.
	console.log(
		update
			? "\nA result outside the JSON Schema was not written: fix the output, or the types and `bun run --cwd conformance schema` if the field is legitimate."
			: "\nIf this change is intentional, re-run with --update, review the resulting git diff carefully, and commit the new goldens.",
	);
	process.exit(1);
}
