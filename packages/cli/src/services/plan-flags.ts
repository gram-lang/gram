import {
	type ChoiceSetting,
	type ClockMode,
	type TemperatureUnit,
	type ViewSettings,
	VIEW_SETTINGS,
	chooseClock,
	systemLocale,
} from "@gram-lang/renderer";
import type { Availability } from "@gram-lang/scheduler";
import {
	WEEKDAYS,
	availabilityEntries,
	isCalendarDate,
	isTimeZone,
	parseAvailability as parseEntries,
	parseInstant,
	parseMealTimes as readMealTimes,
	parseLocalDateTime,
} from "@gram-lang/scheduler";
import { ExitCode, GramCLIError } from "../errors";

const fail = (message: string): never => {
	throw new GramCLIError(message, ExitCode.Error);
};

/**
 * Every value given to a flag that may be repeated (`--available a --available
 * b`). citty keeps the last one of a repeated flag, so these come from the raw
 * arguments, `--flag value` and `--flag=value` alike.
 */
export function collectFlag(rawArgs: string[], name: string): string[] {
	const values: string[] = [];
	const long = `--${name}`;
	for (let i = 0; i < rawArgs.length; i++) {
		const arg = rawArgs[i]!;
		if (arg === long) {
			const next = rawArgs[i + 1];
			if (next !== undefined) values.push(next);
			i++;
		} else if (arg.startsWith(`${long}=`)) {
			values.push(arg.slice(long.length + 1));
		}
	}
	return values;
}

/**
 * `--serve "2026-10-11 13:00"`: a local date and time, in the time zone of the
 * plan. A `T` instead of the space works too, and so does a 12-hour time
 * ("2026-10-11 1:00 pm").
 */
export function parseServe(value: unknown): string {
	const text = String(value ?? "").trim();
	const parsed = parseLocalDateTime(text);
	if (parsed.ok) return parsed.local;
	return parsed.reason === "date"
		? fail(`--serve "${text}": ${parsed.date} is not a day of the calendar.`)
		: fail(
				`Expected --serve like "2026-10-11 13:00" or "2026-10-11 1:00 pm" (a local date and time), got "${text}".`,
			);
}

/**
 * `--now`: the present, an instant with `Z` or an offset
 * ("2026-10-11T11:00:00Z") or a local date and time in the time zone of the
 * plan. Without it, now. Checked here so a typo is a message, not a stack
 * trace raised while the plan is drawn.
 */
export function parseNow(value: unknown, timeZone: string): string {
	if (value === undefined || value === null || value === "") {
		return new Date().toISOString();
	}
	const text = String(value).trim();
	try {
		parseInstant(text, timeZone);
		return text;
	} catch {
		return fail(
			`Expected --now like "2026-10-11T11:00:00Z" or "2026-10-11T13:00" (a local date and time), got "${text}".`,
		);
	}
}

/**
 * The time zone of a plan, from the first of: `--tz Europe/Paris`, the
 * `timezone` of the project (or global) config, this machine's. A typo is a
 * clear message naming where it came from, not a stack trace, and it is only
 * raised here: the other commands never look at the setting.
 */
export function parseTimeZone(value: unknown, configured?: string): string {
	if (typeof value === "string" && value !== "") {
		return isTimeZone(value)
			? value
			: fail(
					`Unknown time zone "${value}". Use an IANA name like Europe/Paris.`,
				);
	}
	if (configured !== undefined && configured !== "") {
		return isTimeZone(configured)
			? configured
			: fail(
					`Unknown time zone "${configured}" in the \`timezone\` setting of .gram/config.yaml. Use an IANA name like Europe/Paris, or fix it with \`gram config set timezone <zone>\`.`,
				);
	}
	return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * When the cook is available, from the first of: the `--available` entries,
 * the `availability` setting of the project (or global) config (one entry or
 * a list of them, in the same syntax), all day. Each entry is one of:
 *   08:00-22:00            every day (or 8am-10pm: 24 or 12 hours)
 *   fri=18:00-22:00        a day of the week (mon … sun)
 *   2026-10-09=none        a date (none: not available at all)
 * Several ranges go after one key, separated by commas, and an entry may be
 * repeated to add to it. Like `timezone`, the setting is only checked here.
 */
export function parseAvailability(
	entries: string[],
	configured?: unknown,
): Availability {
	const fromConfig = entries.length === 0 && configured !== undefined;
	const given = fromConfig ? configEntries(configured) : entries;
	const parsed = parseEntries(given);
	if (parsed.ok) return parsed.availability;
	const name = fromConfig ? "availability" : "--available";
	const where = fromConfig
		? " in the `availability` setting of .gram/config.yaml"
		: "";
	const fix = fromConfig
		? ", or fix it with `gram config set availability <ranges>`"
		: "";
	if (parsed.reason === "key") {
		return fail(
			`Unknown ${name} key "${parsed.part}"${where}: use a day of the week (${WEEKDAYS.join(", ")}) or a date like 2026-10-09${fix}.`,
		);
	}
	return fail(
		`Expected ${name} like 08:00-22:00 or 8am-10pm (several: 08:00-09:00,18:00-22:00, none for no availability)${where}, got "${parsed.part}" in "${parsed.entry}"${fix}.`,
	);
}

/** The entries of the `availability` setting: one entry, or a list of them. */
function configEntries(configured: unknown): string[] {
	return (
		availabilityEntries(configured) ??
		fail(
			"The `availability` setting of .gram/config.yaml must be an entry like 08:00-22:00 or 8am-10pm, or a list of them.",
		)
	);
}

/**
 * `--meal-times 12:30,20:00` (or 12:30pm,8pm), else the `mealTimes` of the config, else none
 * (the scheduler's defaults, 12:30 and 20:00).
 */
export function parseMealTimes(
	value: unknown,
	configured?: string[],
): string[] | undefined {
	const raw =
		typeof value === "string" && value !== ""
			? value.split(",").map((v) => v.trim())
			: configured;
	if (raw === undefined || raw.length === 0) return undefined;
	const parsed = readMealTimes(raw);
	if (parsed.ok) return parsed.times;
	return fail(
		`Expected --meal-times like 12:30,20:00 or 12:30pm,8pm (the \`mealTimes\` setting is a list of times), got "${parsed.part}".`,
	);
}

/** A bound of `--find`: a date alone, or a date and a time; `null` otherwise. */
function findBound(text: string): string | null {
	const bound = text.trim();
	if (isCalendarDate(bound)) return bound;
	const parsed = parseLocalDateTime(bound);
	return parsed.ok ? parsed.local : null;
}

/**
 * `--find 2026-10-12/2026-10-15`: the two local bounds of the search, each a
 * date or a date and time ("2026-10-12 18:00", "2026-10-12 6pm"). A bare date
 * as the end means the whole day.
 */
export function parseFindRange(value: unknown): { from: string; to: string } {
	const text = String(value ?? "").trim();
	const parts = text.split("/");
	const [from, to] = parts.length === 2 ? parts.map(findBound) : [];
	// Both normalized ("2026-10-12T09:00"), so they compare as text.
	if (!from || !to || from > to) {
		return fail(
			`Expected --find like "2026-10-12/2026-10-15" (a start and an end, local dates or date and time, in that order), got "${text}".`,
		);
	}
	return { from, to };
}

/** How a run sheet is written: its clock, and the machine's locale for `auto`. */
export interface ClockChoice {
	clock: ClockMode;
	/** This machine's locale (`LC_ALL`, `LC_TIME`, `LANG`), when it names one. */
	locale?: string;
}

/**
 * The clock of a run sheet, from the first of: `--clock 12h|24h`, the `clock`
 * setting of the project (or global) config, the region of this machine's
 * locale (`auto`), read from `env`. Like `timezone`, the setting is only
 * checked here.
 */
export function resolveClock(
	flag: ClockMode | undefined,
	configured?: unknown,
	env: Record<string, string | undefined> = process.env,
): ClockChoice {
	const setting = configuredViewSetting("clock", configured);
	const locale = systemLocale(env, process.platform);
	return {
		clock: chooseClock(flag, setting),
		...(locale !== undefined && { locale }),
	};
}

/** The view settings `.gram/config.yaml` may give a default to. */
type ConfigurableViewSetting = "clock" | "temperatureUnit";

/**
 * A view setting of the project (or global) config, checked against its
 * values: `undefined` when it is not set, and a typo ends the command with
 * the fix. Only checked by the commands that use it, so a typo never stops
 * the others.
 */
export function configuredViewSetting<K extends ConfigurableViewSetting>(
	key: K,
	configured: unknown,
): ViewSettings[K] | undefined {
	if (configured === undefined || configured === null) return undefined;
	// Both are choices: `ConfigurableViewSetting` lists no flag.
	const setting = VIEW_SETTINGS[key] as ChoiceSetting;
	if (!setting.accepts(configured)) {
		return fail(
			`Unknown \`${key}\` setting "${String(configured)}" in .gram/config.yaml: use ${setting.values.join(", ")}, or fix it with \`gram config set ${key} <value>\`.`,
		);
	}
	return configured as ViewSettings[K];
}

/**
 * `settings` with the unit of the temperatures resolved against the config
 * (see `resolveTemperatureUnit`), for the commands that show a recipe.
 */
export function withConfiguredTemperatureUnit(
	settings: Partial<ViewSettings>,
	config: { temperatureUnit?: unknown },
): Partial<ViewSettings> {
	return {
		...settings,
		temperatureUnit: resolveTemperatureUnit(
			settings.temperatureUnit,
			config.temperatureUnit,
		),
	};
}

/**
 * The unit the temperatures are shown in, from the first of:
 * `--temperature-unit`, the `temperatureUnit` setting of the project (or
 * global) config, `source`. An explicit `--temperature-unit source` wins over
 * the config. Since 1.7.0.
 */
export function resolveTemperatureUnit(
	flag: TemperatureUnit | undefined,
	configured?: unknown,
): TemperatureUnit {
	return (
		flag ??
		configuredViewSetting("temperatureUnit", configured) ??
		VIEW_SETTINGS.temperatureUnit.default
	);
}
