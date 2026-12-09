import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { ArgsDef, ParsedArgs } from "citty";
import { parseInstant, toUtcIso } from "@gram-lang/scheduler";
import { reportUnusedStock, resolveStockFromConfig } from "../core/stock";
import { ExitCode, GramCLIError } from "../errors";
import type { GramConfig } from "../types";
import {
	PLAN_FORMATS,
	type PlanFormat,
	findPlan,
	formatPlan,
	planRecipe,
	planToICS,
} from "./planner";
import {
	parseFindRange,
	parseMealTimes,
	parseServe,
	resolveClock,
	resolveTemperatureUnit,
} from "./plan-flags";
import { PLAN_FLAG_ARGS, resolveKitchenContext } from "./plan-options";
import { resolveScaleArg } from "./scaler";
import {
	RUN_SHEET_SETTINGS,
	readViewSettingArgs,
	viewSettingArgs,
} from "./setting-args";

/** The flags of `gram plan`. */
export const PLAN_ARGS = {
	file: {
		type: "positional",
		required: true,
		description: "Path to a .gram recipe file",
	},
	...PLAN_FLAG_ARGS,
	find: {
		type: "string",
		description:
			'List the serving times that work between two local moments, e.g. "2026-10-12/2026-10-15", instead of writing the plan',
	},
	"meal-times": {
		type: "string",
		description:
			"Times of day --find tries, comma-separated, in 24 or 12 hours: 12:30,20:00 or 12:30pm,8pm (default: the `mealTimes` setting, else 12:30,20:00)",
	},
	format: {
		type: "string",
		description: `Output format: ${PLAN_FORMATS.join(" | ")} (default: text)`,
	},
	ics: {
		type: "string",
		description:
			"Also write the plan as an iCalendar file, one event per visit to the kitchen, in UTC, with an alarm before it (needs --serve)",
	},
	scale: {
		type: "string",
		description:
			"Scale factor (e.g. 1.5) or reference ingredient (e.g. farine=300g)",
	},
	...viewSettingArgs(RUN_SHEET_SETTINGS),
	stock: {
		type: "string",
		description:
			"Comma-separated @use specifiers already on hand for this plan (e.g. @bases/pate.gram,./levain.gram)",
	},
} as const satisfies ArgsDef;

/**
 * Where `gram plan` runs: the working directory, the environment and the two
 * streams it writes to (by default, those of the process).
 */
export interface PlanRunContext {
	config: GramConfig;
	/** The working directory paths are read from (default: `process.cwd()`). */
	cwd?: string;
	/** The environment the locale is read from (default: `process.env`). */
	env?: Record<string, string | undefined>;
	/** Where the plan goes. */
	stdout?: (text: string) => void;
	/** Where the warnings and the status go. */
	stderr?: (text: string) => void;
}

/**
 * `gram plan` without the process: reads the flags, plans the recipe, writes
 * it out and the calendar when asked. Throws a `GramCLIError` on a bad flag;
 * the command turns it into a message and an exit code.
 */
export async function runPlan(
	args: ParsedArgs<typeof PLAN_ARGS>,
	rawArgs: string[],
	{
		config,
		cwd = process.cwd(),
		env = process.env,
		stdout = (text) => process.stdout.write(text),
		stderr = (text) => process.stderr.write(text),
	}: PlanRunContext,
): Promise<void> {
	const file = resolve(cwd, args.file);
	const format = String(args.format ?? "text") as PlanFormat;
	if (!PLAN_FORMATS.includes(format)) {
		throw new GramCLIError(
			`Unknown --format value "${args.format}". Expected one of: ${PLAN_FORMATS.join(", ")}.`,
			ExitCode.Error,
		);
	}
	const kitchen = resolveKitchenContext(args, rawArgs, config);
	const { timeZone, availability, now } = kitchen;
	const serveAt =
		args.serve === undefined || args.serve === ""
			? undefined
			: parseServe(args.serve);
	if (args.ics && serveAt === undefined) {
		throw new GramCLIError(
			"--ics needs --serve (when it is served): a calendar event needs a date.",
			ExitCode.Error,
		);
	}
	if (args.find && serveAt !== undefined) {
		throw new GramCLIError(
			"--find looks for the serving time: it doesn't go with --serve.",
			ExitCode.Error,
		);
	}
	// An unknown value is thrown, like every other bad flag of the plan.
	const { miseEnPlace, rests, comments, clock, temperatureUnit } =
		readViewSettingArgs(args, RUN_SHEET_SETTINGS, (error) => {
			throw error;
		});
	const stock = resolveStockFromConfig(args.stock, config, cwd);
	const scaleFactor =
		(await resolveScaleArg(
			args.scale,
			file,
			null,
			config.language,
			config.paths,
		)) ?? 1;

	const result = await planRecipe(file, {
		serveAt,
		timeZone,
		availability,
		now,
		miseEnPlace,
		rests,
		comments,
		temperatureUnit: resolveTemperatureUnit(
			temperatureUnit,
			config.temperatureUnit,
		),
		...resolveClock(clock, config.clock, env),
		scaleFactor,
		lang: config.language,
		paths: config.paths,
		stock,
	});
	reportUnusedStock("gram plan", "planned", stock, [result], stderr);

	if (args.find !== undefined && args.find !== "") {
		if (format === "html") {
			throw new GramCLIError(
				"--find writes text, md or json, not html.",
				ExitCode.Error,
			);
		}
		const range = parseFindRange(args.find);
		const mealTimes = parseMealTimes(args["meal-times"], config.mealTimes);
		stdout(
			findPlan(result, range, format as "text" | "md" | "json", {
				mealTimes,
				lang: config.language,
			}),
		);
		return;
	}

	stdout(formatPlan(result, format, config.language));

	if (args.ics) {
		const path = resolve(cwd, args.ics);
		const stamp = toUtcIso(parseInstant(now, timeZone));
		await writeFile(path, planToICS(result, stamp, config.language), "utf-8");
		stderr(`Calendar written to ${path}\n`);
	}
}
