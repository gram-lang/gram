import { defineCommand } from "citty";
import { spinner, log } from "@clack/prompts";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import chalk from "chalk";
import pLimit from "p-limit";
import { loadConfig } from "../core/config";
import { loadDbSafe } from "../core/db";
import { resolveGlob } from "../core/glob";
import { filterModuleRoots } from "../core/module-roots";
import { resolveStockFromConfig, reportUnusedStock } from "../core/stock";
import { reportRejectedIngredients } from "../ui/diagnostics";
import { buildFiles } from "../services/builder";
import {
	readRecipeSettingArgs,
	recipeSettingArgs,
} from "../services/setting-args";
import { parseScaleArg } from "../services/scaler";
import { ExitCode, exitOnError, getErrorMessage } from "../errors";
import { BUILD_FORMATS, type BuildFormat } from "../types";

export default defineCommand({
	meta: {
		name: "build",
		description: "Compile .gram recipes to JSON",
	},
	args: {
		pattern: {
			type: "positional",
			description: "File path or glob pattern (default: **/*.gram)",
			required: false,
		},
		scale: {
			type: "string",
			description: "Scale factor applied to all recipes (e.g. 2, 0.5)",
		},
		output: {
			type: "string",
			alias: "o",
			description: "Output directory (omit to write JSON to stdout)",
		},
		format: {
			type: "string",
			description: `JSON format: ${BUILD_FORMATS.join(" | ")} (default: 1). Format 2 is experimental: its shape may still change before Gram 2.0`,
		},
		pretty: {
			type: "boolean",
			description: "Pretty-print JSON output",
			default: false,
		},
		db: {
			type: "string",
			description: "Path to ingredient database YAML",
		},
		"skip-db": {
			type: "boolean",
			description: "Skip ingredient database enrichment",
			default: false,
		},
		...recipeSettingArgs(),
		"include-modules": {
			type: "boolean",
			description:
				"Also build files imported by another matched recipe (by default they're excluded from a glob/multi-file batch)",
			default: false,
		},
		stock: {
			type: "string",
			description:
				"Comma-separated @use specifiers already on hand for this build (e.g. @bases/pate.gram,./levain.gram)",
		},
	},
	async run({ args }) {
		let scaleFactor: number | undefined;
		if (args.scale) {
			try {
				const parsed = parseScaleArg(args.scale as string);
				if (parsed.type === "ref") {
					process.stderr.write(
						"gram build: Reference mode (id=value) is not available for gram build. Use a numeric factor (e.g. --scale 2).\n",
					);
					process.exit(ExitCode.Error);
				}
				scaleFactor = parsed.value;
			} catch (err) {
				process.stderr.write(`gram build: ${getErrorMessage(err)}\n`);
				process.exit(ExitCode.Error);
			}
		}

		const format = String(args.format ?? "1") as BuildFormat;
		if (!BUILD_FORMATS.includes(format)) {
			process.stderr.write(
				`gram build: Unknown --format value "${args.format}". Expected one of: ${BUILD_FORMATS.join(", ")}.\n`,
			);
			process.exit(ExitCode.Error);
		}

		const toStdout = !args.output;

		// In pipe mode, ALL errors must go to stderr to preserve stdout purity
		if (toStdout) {
			try {
				await runToStdout({
					...args,
					_scaleFactor: scaleFactor,
					_format: format,
				});
			} catch (err) {
				const msg = getErrorMessage(err);
				process.stderr.write(`gram build: ${msg}\n`);
				process.exit(ExitCode.Error);
			}
			return;
		}

		await runToFiles({ ...args, _scaleFactor: scaleFactor, _format: format });
	},
});

type Args = {
	_: string[];
	pattern?: string;
	scale?: string;
	_scaleFactor?: number;
	_format: BuildFormat;
	output?: string;
	pretty: boolean;
	db?: string;
	"skip-db": boolean;
	"include-modules": boolean;
	stock?: string;
	[flag: string]: unknown;
};

async function resolveInputs(args: Args) {
	const patterns = args._.length > 0 ? args._ : ["**/*.gram"];
	let files: string[] = [];
	try {
		files = await resolveGlob(patterns);
	} catch (err) {
		exitOnError(err);
	}
	if (!args["include-modules"]) {
		files = await filterModuleRoots(files);
	}
	const config = await loadConfig();
	const dbResult = args["skip-db"] ? null : await loadDbSafe(config, args.db);
	if (dbResult) reportRejectedIngredients(dbResult.rejected, dbResult.dbPath);
	const stock = resolveStockFromConfig(args.stock, config);
	return {
		recipe: readRecipeSettingArgs(args),
		files,
		db: dbResult?.data ?? null,
		lang: config.language,
		paths: config.paths,
		stock,
	};
}

async function runToStdout(args: Args) {
	const { files, db, lang, paths, stock, recipe } = await resolveInputs(args);
	const results = await buildFiles(files, {
		db: db ?? undefined,
		recipe,
		scaleFactor: args._scaleFactor,
		format: args._format,
		lang,
		paths,
		stock,
	});
	const indent = args.pretty ? 2 : undefined;
	for (const { data } of results) {
		process.stdout.write(`${JSON.stringify(data, null, indent)}\n`);
	}
	reportUnusedStock("gram build", "built", stock, results);
}

async function runToFiles(args: Args) {
	const { files, db, lang, paths, stock, recipe } = await resolveInputs(args);
	const outDir = args.output!;
	const n = files.length;

	const s = spinner();
	s.start(`Building ${n} file${n !== 1 ? "s" : ""}…`);

	const results = await buildFiles(files, {
		db: db ?? undefined,
		recipe,
		scaleFactor: args._scaleFactor,
		format: args._format,
		lang,
		paths,
		stock,
	});

	s.stop(`Built ${n} file${n !== 1 ? "s" : ""}.`);

	reportUnusedStock("gram build", "built", stock, results);

	await mkdir(outDir, { recursive: true });

	const indent = args.pretty ? 2 : undefined;
	const writeLimit = pLimit(20);
	await Promise.all(
		results.map(({ slug, data }) =>
			writeLimit(() =>
				writeFile(
					join(outDir, `${slug}.json`),
					`${JSON.stringify(data, null, indent)}\n`,
				),
			),
		),
	);

	log.success(
		`Wrote ${results.length} JSON file${results.length !== 1 ? "s" : ""} to ${chalk.dim(outDir)}.`,
	);
}
