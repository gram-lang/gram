/**
 * Writes the JSON Schema of the compiled and the analyzed result
 * (`compiled.schema.json`, `analyzed.schema.json`) from the TypeScript types
 * of `src/`, the only description maintained by hand.
 *
 *   bun run schema/generate.ts           write both files
 *   bun run schema/generate.ts --check   fail if a file is not up to date
 *
 * `ts-json-schema-generator` reads the types; a short pass then moves its
 * draft-07 output to draft 2020-12, where `deprecated` is a standard keyword.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createGenerator, createProgram } from "ts-json-schema-generator";

const here = dirname(fileURLToPath(import.meta.url));

interface Root {
	type: string;
	file: string;
	title: string;
	description: string;
}

const ROOTS: Root[] = [
	{
		type: "CompiledResult",
		file: "compiled.schema.json",
		title: "Gram compiled recipe",
		description:
			"What compile() returns (composed by finalizeComposed()), as conformance/cases/*/compiled.json holds it. Generated from the TypeScript types by conformance/schema/generate.ts: do not edit.",
	},
	{
		type: "AnalyzedResult",
		file: "analyzed.schema.json",
		title: "Gram analyzed recipe",
		description:
			"What analyze() returns for a compiled recipe, as conformance/cases/*/analyzed.json holds it. Generated from the TypeScript types by conformance/schema/generate.ts: do not edit.",
	},
];

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/**
 * Draft-07 output of the generator to draft 2020-12: `definitions` becomes
 * `$defs`, and `deprecated: "<message>"` (the generator keeps the JSDoc text)
 * becomes `deprecated: true` with the message added to `description`, both
 * standard annotations that Ajv accepts in strict mode.
 */
function toDraft2020(node: Json): Json {
	if (Array.isArray(node)) return node.map(toDraft2020);
	if (node === null || typeof node !== "object") return node;
	const out: { [key: string]: Json } = {};
	for (const [key, value] of Object.entries(node)) {
		if (key === "$ref" && typeof value === "string") {
			out.$ref = value.replace("#/definitions/", "#/$defs/");
		} else if (key === "definitions") {
			out.$defs = toDraft2020(value);
		} else if (key === "deprecated" && typeof value === "string") {
			out.deprecated = true;
			const note = `Deprecated: ${value}`;
			out.description =
				typeof node.description === "string"
					? `${node.description}\n\n${note}`
					: note;
		} else if (key === "description" && typeof node.deprecated === "string") {
			// Written together with `deprecated` above.
		} else {
			out[key] = toDraft2020(value);
		}
	}
	return out;
}

export function generateSchemas(): Map<string, string> {
	const config = {
		path: join(here, "types.ts"),
		tsconfig: join(here, "tsconfig.json"),
		expose: "export" as const,
		jsDoc: "extended" as const,
		additionalProperties: false,
		topRef: true,
	};
	const program = createProgram(config);
	const leaked = program
		.getSourceFiles()
		.map((f) => f.fileName)
		.filter((name) => /\/packages\/[^/]+\/dist\//.test(name));
	if (leaked.length > 0) {
		throw new Error(
			`schema/tsconfig.json leaves these to dist/ (map their package to src/): ${leaked.join(", ")}`,
		);
	}

	const files = new Map<string, string>();
	for (const root of ROOTS) {
		const schema = createGenerator({
			...config,
			type: root.type,
			tsProgram: program,
		}).createSchema(root.type) as Json;
		const { $schema: _draft07, ...body } = toDraft2020(schema) as {
			[key: string]: Json;
		};
		const document = {
			$schema: "https://json-schema.org/draft/2020-12/schema",
			title: root.title,
			description: root.description,
			...body,
		};
		files.set(root.file, `${JSON.stringify(document, null, "\t")}\n`);
	}
	return files;
}

if (import.meta.main) {
	const check = process.argv.includes("--check");
	const stale: string[] = [];
	for (const [file, content] of generateSchemas()) {
		const path = join(here, file);
		if (check) {
			let current = "";
			try {
				current = readFileSync(path, "utf8");
			} catch {}
			if (current !== content) stale.push(file);
		} else {
			writeFileSync(path, content);
			console.log(`wrote schema/${file}`);
		}
	}
	if (stale.length > 0) {
		console.error(
			`conformance/schema: ${stale.join(", ")} not up to date with the types: run \`bun run --cwd conformance schema\`.`,
		);
		process.exit(1);
	}
	if (check) console.log("conformance/schema: up to date.");
}
