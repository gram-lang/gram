import { getView } from "@gram-lang/renderer";
import { describe, expect, it } from "bun:test";
import { GramCLIError } from "../src/errors";
import { resolveExportView } from "../src/services/plan-options";
import {
	collectFlag,
	parseAvailability,
	parseFindRange,
	parseNow,
	parseServe,
	parseTimeZone,
	configuredViewSetting,
	resolveClock,
	resolveTemperatureUnit,
} from "../src/services/plan-flags";

const messageOf = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		expect(e).toBeInstanceOf(GramCLIError);
		return (e as Error).message;
	}
	throw new Error("did not throw");
};

describe("collectFlag", () => {
	it("reads a flag given several times, with a space or an equals sign", () => {
		expect(
			collectFlag(
				[
					"f.gram",
					"--available",
					"08:00-22:00",
					"--available=fri=18:00-22:00",
					"--serve",
					"x",
				],
				"available",
			),
		).toEqual(["08:00-22:00", "fri=18:00-22:00"]);
	});

	it("finds nothing when the flag is absent or has no value", () => {
		expect(collectFlag(["f.gram"], "available")).toEqual([]);
		expect(collectFlag(["--available"], "available")).toEqual([]);
	});
});

describe("parseServe", () => {
	it("reads a local date and time, with a space or a T", () => {
		expect(parseServe("2026-10-11 13:00")).toBe("2026-10-11T13:00");
		expect(parseServe("2026-10-11T9:05")).toBe("2026-10-11T09:05");
	});

	it("reads a time in 12 hours", () => {
		expect(parseServe("2026-10-11 1:00 pm")).toBe("2026-10-11T13:00");
		expect(parseServe("2026-10-11 8PM")).toBe("2026-10-11T20:00");
		expect(parseServe("2026-10-11 12:15am")).toBe("2026-10-11T00:15");
		expect(messageOf(() => parseServe("2026-10-11 13pm"))).toContain(
			'"2026-10-11 1:00 pm"',
		);
	});

	it("explains what it expects", () => {
		expect(messageOf(() => parseServe("sunday"))).toContain(
			'"2026-10-11 13:00"',
		);
		expect(messageOf(() => parseServe(undefined))).toContain("--serve");
	});

	it("refuses a day the calendar does not have, instead of moving it to March", () => {
		expect(messageOf(() => parseServe("2026-02-30 20:00"))).toBe(
			'--serve "2026-02-30 20:00": 2026-02-30 is not a day of the calendar.',
		);
		expect(parseServe("2028-02-29 20:00")).toBe("2028-02-29T20:00");
	});
});

describe("parseFindRange", () => {
	it("reads two local bounds", () => {
		expect(parseFindRange("2026-10-12/2026-10-15 20:00")).toEqual({
			from: "2026-10-12",
			to: "2026-10-15T20:00",
		});
	});

	it("reads bounds in 12 hours", () => {
		expect(parseFindRange("2026-10-12 6pm/2026-10-12 10:30 pm")).toEqual({
			from: "2026-10-12T18:00",
			to: "2026-10-12T22:30",
		});
	});

	it("compares the bounds once padded, not as written", () => {
		// "9:00" sorts after "10:00" as text: it must be read as 09:00.
		expect(parseFindRange("2026-10-12 9:00/2026-10-12 10:00")).toEqual({
			from: "2026-10-12T09:00",
			to: "2026-10-12T10:00",
		});
		expect(
			messageOf(() => parseFindRange("2026-10-12 25:99/2026-10-13")),
		).toContain("--find");
		expect(messageOf(() => parseFindRange("2026-10-13/2026-10-12"))).toContain(
			"in that order",
		);
	});

	it("refuses a bound the calendar does not have", () => {
		expect(messageOf(() => parseFindRange("2026-02-28/2026-02-31"))).toContain(
			'Expected --find like "2026-10-12/2026-10-15"',
		);
		expect(
			messageOf(() => parseFindRange("2026-02-30 12:00/2026-03-02")),
		).toContain("--find");
	});
});

describe("parseNow", () => {
	it("is now without a value", () => {
		const before = Date.now();
		const now = Date.parse(parseNow(undefined, "Europe/Paris"));
		expect(now).toBeGreaterThanOrEqual(before);
	});

	it("takes an instant or a local date and time, as written", () => {
		expect(parseNow("2026-10-01T09:00:00Z", "Europe/Paris")).toBe(
			"2026-10-01T09:00:00Z",
		);
		expect(parseNow("2026-10-10T10:00", "Europe/Paris")).toBe(
			"2026-10-10T10:00",
		);
	});

	it("refuses what it cannot read, saying what it expects", () => {
		expect(messageOf(() => parseNow("banana", "Europe/Paris"))).toBe(
			'Expected --now like "2026-10-11T11:00:00Z" or "2026-10-11T13:00" (a local date and time), got "banana".',
		);
		expect(messageOf(() => parseNow("2026-02-30T10:00", "UTC"))).toContain(
			"--now",
		);
		// With a Z or an offset too, instead of rolling over to March 2.
		for (const value of [
			"2026-02-30T10:00Z",
			"2026-10-11Z",
			"1/2/2026 10:00 +0100",
		]) {
			expect(messageOf(() => parseNow(value, "UTC"))).toContain(
				`got "${value}"`,
			);
		}
	});
});

describe("parseTimeZone", () => {
	const machine = Intl.DateTimeFormat().resolvedOptions().timeZone;

	it("accepts an IANA zone and falls back on the machine's", () => {
		expect(parseTimeZone("Europe/Paris")).toBe("Europe/Paris");
		expect(parseTimeZone(undefined)).toBe(machine);
		expect(parseTimeZone("")).toBe(machine);
	});

	it("takes the configured zone before the machine's", () => {
		expect(parseTimeZone(undefined, "Asia/Tokyo")).toBe("Asia/Tokyo");
		expect(parseTimeZone("", "Asia/Tokyo")).toBe("Asia/Tokyo");
	});

	it("takes the flag before the configured zone", () => {
		expect(parseTimeZone("Europe/Paris", "Asia/Tokyo")).toBe("Europe/Paris");
	});

	it("does not look at the configured zone when the flag is given", () => {
		expect(parseTimeZone("Europe/Paris", "Mars/Olympus")).toBe("Europe/Paris");
	});

	it("refuses a zone that does not exist, by name", () => {
		expect(messageOf(() => parseTimeZone("Mars/Olympus"))).toContain(
			"Mars/Olympus",
		);
	});

	it("says a bad configured zone comes from the setting, and how to fix it", () => {
		const message = messageOf(() => parseTimeZone(undefined, "Mars/Olympus"));
		expect(message).toContain("Mars/Olympus");
		expect(message).toContain("timezone");
		expect(message).toContain("gram config set timezone");
	});
});

describe("parseAvailability", () => {
	it("is available all day without any entry", () => {
		expect(parseAvailability([])).toEqual({
			daily: [{ start: "00:00", end: "24:00" }],
		});
	});

	it("reads a default range, a weekday and a date", () => {
		expect(
			parseAvailability(["08:00-22:00", "fri=18:00-22:00", "2026-10-09=none"]),
		).toEqual({
			daily: [{ start: "08:00", end: "22:00" }],
			weekdays: { fri: [{ start: "18:00", end: "22:00" }] },
			dates: { "2026-10-09": [] },
		});
	});

	it("takes several ranges after one key, or the same key again", () => {
		expect(
			parseAvailability([
				"sat=08:00-09:00,18:00-22:00",
				"sat=23:00-02:00",
				"07:00-08:00",
			]),
		).toEqual({
			daily: [{ start: "07:00", end: "08:00" }],
			weekdays: {
				sat: [
					{ start: "08:00", end: "09:00" },
					{ start: "18:00", end: "22:00" },
					{ start: "23:00", end: "02:00" },
				],
			},
		});
	});

	it("reads ranges in 12 hours, the midnight that ends one as 24:00", () => {
		expect(parseAvailability(["8am-10pm", "sat=6pm-12am"])).toEqual({
			daily: [{ start: "08:00", end: "22:00" }],
			weekdays: { sat: [{ start: "18:00", end: "24:00" }] },
		});
		expect(parseAvailability([], "8:30 am - 10:00 pm")).toEqual({
			daily: [{ start: "08:30", end: "22:00" }],
		});
	});

	it("refuses a date the calendar does not have, which would never apply", () => {
		expect(messageOf(() => parseAvailability(["2026-02-30=none"]))).toContain(
			'Unknown --available key "2026-02-30"',
		);
	});

	it("reads a weekday in any case, and none as not available", () => {
		expect(parseAvailability(["SUN=none"])).toMatchObject({
			weekdays: { sun: [] },
		});
	});

	it("takes the availability setting of the config without --available", () => {
		expect(parseAvailability([], "08:00-22:00")).toEqual({
			daily: [{ start: "08:00", end: "22:00" }],
		});
		expect(parseAvailability([], ["09:00-21:00", "sun=none"])).toEqual({
			daily: [{ start: "09:00", end: "21:00" }],
			weekdays: { sun: [] },
		});
		expect(parseAvailability([], "")).toEqual({
			daily: [{ start: "00:00", end: "24:00" }],
		});
	});

	it("lets --available replace the setting, not add to it", () => {
		expect(parseAvailability(["18:00-22:00"], ["08:00-09:00"])).toEqual({
			daily: [{ start: "18:00", end: "22:00" }],
		});
	});

	it("names the setting when it is the setting that is wrong", () => {
		const range = messageOf(() => parseAvailability([], "8-22"));
		expect(range).toContain("`availability` setting of .gram/config.yaml");
		expect(range).toContain("gram config set availability");
		expect(
			messageOf(() => parseAvailability([], ["someday=08:00-22:00"])),
		).toContain('Unknown availability key "someday"');
		expect(messageOf(() => parseAvailability([], 8))).toContain(
			"must be an entry like 08:00-22:00",
		);
		expect(messageOf(() => parseAvailability(["8-22"]))).toContain(
			"Expected --available like",
		);
	});

	it("refuses what it cannot read, saying what it expects", () => {
		expect(messageOf(() => parseAvailability(["8-22"]))).toContain(
			"08:00-22:00",
		);
		expect(messageOf(() => parseAvailability(["fri=18:00"]))).toContain(
			"18:00",
		);
		expect(
			messageOf(() => parseAvailability(["someday=08:00-22:00"])),
		).toContain("someday");
		expect(messageOf(() => parseAvailability(["25:00-26:00"]))).toContain(
			"25:00",
		);
	});
});

const recipeView = getView("recipe");
const runSheetView = getView("runSheet");

describe("resolveExportView", () => {
	const view = (args: Record<string, unknown>, raw: string[] = []) =>
		resolveExportView(args, raw, {});

	it("is the recipe by default", () => {
		expect(view({})).toEqual({ view: recipeView });
		expect(view({ view: "recipe" })).toEqual({ view: recipeView });
	});

	it("reads the serving time, the zone, the availability and the present for the run sheet", () => {
		expect(
			view(
				{
					view: "run-sheet",
					serve: "2026-10-11 13:00",
					tz: "Europe/Paris",
					now: "2026-10-01T09:00:00Z",
				},
				["--available", "08:00-22:00"],
			),
		).toEqual({
			view: runSheetView,
			serveAt: "2026-10-11T13:00",
			kitchen: {
				timeZone: "Europe/Paris",
				availability: { daily: [{ start: "08:00", end: "22:00" }] },
				now: "2026-10-01T09:00:00Z",
			},
			clock: expect.objectContaining({ clock: "auto" }),
		});
	});

	it("reads the clock of the run sheet from --clock, else the setting", () => {
		expect(view({ view: "run-sheet", clock: "12h" }, []).clock?.clock).toBe(
			"12h",
		);
		expect(
			resolveExportView({ view: "run-sheet" }, [], { clock: "24h" }).clock
				?.clock,
		).toBe("24h");
		expect(view({ view: "recipe" }, []).clock).toBeUndefined();
	});

	it("reads the configured availability for the run sheet", () => {
		const choice = resolveExportView({ view: "run-sheet" }, [], {
			availability: "fri=18:00-22:00",
		});
		expect(choice.kitchen?.availability).toEqual({
			daily: [],
			weekdays: { fri: [{ start: "18:00", end: "22:00" }] },
		});
	});

	it("lays the run sheet out in days without --serve, in the configured zone", () => {
		const choice = resolveExportView({ view: "run-sheet" }, [], {
			timezone: "Asia/Tokyo",
		});
		expect(choice.view).toBe(runSheetView);
		expect(choice.serveAt).toBeUndefined();
		expect(choice.kitchen?.timeZone).toBe("Asia/Tokyo");
		expect(Date.parse(choice.kitchen?.now ?? "")).toBeGreaterThan(0);
	});

	it("refuses a plan flag with the recipe, which reads the same at any time", () => {
		for (const [args, raw] of [
			[{ serve: "2026-10-11 13:00" }, []],
			[{ tz: "Europe/Paris" }, []],
			[{}, ["--available", "08:00-22:00"]],
			[{ now: "2026-10-01T09:00:00Z" }, []],
		] as const) {
			expect(messageOf(() => view(args, [...raw]))).toContain(
				"--view run-sheet",
			);
		}
	});

	it("refuses an unknown view", () => {
		expect(messageOf(() => view({ view: "gantt" }))).toContain("gantt");
	});
});

describe("resolveClock", () => {
	const withEnv = <T>(env: Record<string, string | undefined>, fn: () => T) => {
		const saved = { ...process.env };
		for (const name of ["LC_ALL", "LC_TIME", "LANG"]) delete process.env[name];
		Object.assign(process.env, env);
		try {
			return fn();
		} finally {
			process.env = saved;
		}
	};

	it("takes --clock, else the setting, else auto", () => {
		expect(resolveClock("12h", "24h").clock).toBe("12h");
		expect(resolveClock(undefined, "24h").clock).toBe("24h");
		expect(resolveClock("auto", "12h").clock).toBe("12h");
		expect(resolveClock(undefined, undefined).clock).toBe("auto");
	});

	it("gives the machine's locale for auto", () => {
		expect(
			withEnv({ LANG: "en_US.UTF-8" }, () => resolveClock(undefined)),
		).toEqual({ clock: "auto", locale: "en_US.UTF-8" });
		expect(
			withEnv({ LANG: "en_US.UTF-8", LC_TIME: "en_GB.UTF-8" }, () =>
				resolveClock(undefined),
			).locale,
		).toBe("en_GB.UTF-8");
		expect(withEnv({ LANG: "C" }, () => resolveClock(undefined))).toEqual({
			clock: "auto",
		});
	});

	it("says a bad setting comes from the config, and how to fix it", () => {
		const message = messageOf(() => resolveClock(undefined, "AM/PM"));
		expect(message).toContain('"AM/PM"');
		expect(message).toContain("auto, 12h, 24h");
		expect(message).toContain("gram config set clock");
	});
});

describe("resolveTemperatureUnit (1.7)", () => {
	it("takes the flag, else the setting, else source", () => {
		expect(resolveTemperatureUnit("celsius", "fahrenheit")).toBe("celsius");
		expect(resolveTemperatureUnit(undefined, "fahrenheit")).toBe("fahrenheit");
		expect(resolveTemperatureUnit(undefined, undefined)).toBe("source");
		expect(resolveTemperatureUnit(undefined, null)).toBe("source");
	});

	it("lets an explicit --temperature-unit source win over the setting", () => {
		expect(resolveTemperatureUnit("source", "celsius")).toBe("source");
	});

	it("refuses a setting it does not know, with the fix", () => {
		expect(messageOf(() => resolveTemperatureUnit(undefined, "kelvin"))).toBe(
			'Unknown `temperatureUnit` setting "kelvin" in .gram/config.yaml: use source, celsius, fahrenheit, or fix it with `gram config set temperatureUnit <value>`.',
		);
	});
});

describe("configuredViewSetting", () => {
	it("checks clock and temperatureUnit with the same message", () => {
		expect(configuredViewSetting("clock", "12h")).toBe("12h");
		expect(configuredViewSetting("clock", undefined)).toBeUndefined();
		expect(messageOf(() => configuredViewSetting("clock", "13h"))).toBe(
			'Unknown `clock` setting "13h" in .gram/config.yaml: use auto, 12h, 24h, or fix it with `gram config set clock <value>`.',
		);
		expect(messageOf(() => resolveClock(undefined, "13h"))).toContain(
			"Unknown `clock` setting",
		);
	});
});
