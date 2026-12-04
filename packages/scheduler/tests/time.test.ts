import { describe, expect, it } from "bun:test";
import {
	availableIntervals,
	gapsBetween,
	mergeIntervals,
} from "../src/availability";
import {
	addDays,
	daysBetween,
	isCalendarDate,
	isTimeZone,
	localDateTime,
	parseClock,
	parseInstant,
	parseLocalIso,
	toLocal,
	toLocalIso,
	toUtcIso,
} from "../src/time";

const PARIS = "Europe/Paris";

describe("local time", () => {
	it("reads a wall-clock time in a zone", () => {
		expect(toUtcIso(parseLocalIso("2026-10-11T13:00", PARIS))).toBe(
			"2026-10-11T11:00:00Z",
		);
		expect(toUtcIso(parseLocalIso("2026-01-11 13:00", PARIS))).toBe(
			"2026-01-11T12:00:00Z",
		);
	});

	it("round-trips", () => {
		const t = parseLocalIso("2026-07-14T09:05", "Asia/Kolkata");
		expect(toLocalIso(t, "Asia/Kolkata")).toBe("2026-07-14T09:05");
	});

	it("moves a time the clocks skip to the next valid one", () => {
		// 2026-03-29, 02:30 does not exist in Paris.
		const t = parseLocalIso("2026-03-29T02:30", PARIS);
		expect(toLocalIso(t, PARIS)).toBe("2026-03-29T03:30");
	});

	it("takes the first of a time that happens twice", () => {
		// 2026-10-25, 02:30 happens at 00:30Z (summer time) and again at 01:30Z.
		const t = parseLocalIso("2026-10-25T02:30", PARIS);
		expect(toUtcIso(t)).toBe("2026-10-25T00:30:00Z");
	});

	it("lasts 25 hours on the day the clocks go back", () => {
		const a = parseLocalIso("2026-10-25T00:00", PARIS);
		const b = parseLocalIso("2026-10-26T00:00", PARIS);
		expect((b - a) / 60).toBe(25);
	});

	it("gives the weekday and the date", () => {
		expect(toLocal(parseLocalIso("2026-10-11T13:00", PARIS), PARIS)).toEqual({
			date: "2026-10-11",
			minuteOfDay: 780,
			weekday: "sun",
		});
	});

	it("reads an instant with an offset or a Z as is", () => {
		expect(parseInstant("2026-10-11T13:00:00+02:00", "UTC")).toBe(
			parseInstant("2026-10-11T11:00:00Z", PARIS),
		);
		expect(parseInstant("2026-10-11T13:00", PARIS)).toBe(
			parseInstant("2026-10-11T11:00:00Z", PARIS),
		);
	});

	it("keeps every ISO form of an instant with its zone", () => {
		const accepted = [
			"2026-10-11T11:00Z",
			"2026-10-11 11:00Z",
			"2026-10-11T11:00:00Z",
			"2026-10-11T11:00:00.000Z",
			"2026-10-11T11:00:00.5Z",
			"2026-10-11T11:00:00.123456Z",
			"2026-10-11T13:00+02:00",
			"2026-10-11T13:00:00+0200",
			"2026-10-11T08:30-02:30",
			"2026-10-12T00:00+13:00",
			"2028-02-29T12:00Z",
			"2026-12-31T23:59:59.999Z",
		];
		for (const value of accepted) {
			// Same instant as the engine reads it, to the millisecond.
			expect(parseInstant(value, PARIS)).toBe(
				Date.parse(value.replace(" ", "T")) / 60_000,
			);
		}
		expect(toUtcIso(parseInstant("2026-10-11T13:00+02:00", PARIS))).toBe(
			"2026-10-11T11:00:00Z",
		);
		// A year before 100 is not read as 19xx.
		expect(parseInstant("0026-10-11T11:00Z", PARIS)).toBe(
			Date.parse("0026-10-11T11:00Z") / 60_000,
		);
		// What `new Date().toISOString()` gives, the default `now`.
		const stamp = new Date(Date.UTC(2026, 9, 11, 11, 0, 0, 42)).toISOString();
		expect(parseInstant(stamp, PARIS) * 60_000).toBe(Date.parse(stamp));
	});

	it("refuses an instant the calendar does not have or that is not ISO", () => {
		const refused = [
			"2026-02-30T10:00Z",
			"2026-02-29T10:00Z",
			"2026-04-31T10:00+02:00",
			"2026-13-01T10:00Z",
			"2026-10-11T24:00Z",
			"2026-10-11T23:60Z",
			"2026-10-11T23:00:60Z",
			"2026-10-11T10:00+24:00",
			"2026-10-11T10:00+01:60",
			"2026-10-11Z",
			"2026-10Z",
			"2026Z",
			"2026-10-11T10Z",
			"Sun Oct 11 2026 11:00 GMT+0200",
			"11 Oct 2026 10:00 Z",
			"2026/10/11 11:00Z",
			"+002026-10-11T11:00Z",
			"1/2/2026 10:00 +0100",
			"2026-10-11T10:00:00.Z",
			"2026-10-11T10:00+1",
		];
		for (const value of refused) {
			expect(() => parseInstant(value, PARIS), value).toThrow(RangeError);
		}
		// A local time stays a wall-clock reading, minutes only.
		expect(() => parseInstant("2026-10-11T13:00:00", PARIS)).toThrow(
			RangeError,
		);
	});

	it("refuses what is not a date-time or a zone", () => {
		expect(() => parseLocalIso("tomorrow", PARIS)).toThrow(RangeError);
		expect(() => parseLocalIso("2026-13-01T10:00", PARIS)).toThrow(RangeError);
		expect(() => parseLocalIso("2026-10-11T25:00", PARIS)).toThrow(RangeError);
		expect(() => toLocal(0, "Nowhere/Land")).toThrow(RangeError);
		expect(() => parseClock("8h")).toThrow(RangeError);
	});

	it("refuses a day the month does not have, instead of rolling over", () => {
		expect(() => parseLocalIso("2026-02-30T20:00", PARIS)).toThrow(
			'"2026-02-30T20:00" is not a valid date-time',
		);
		expect(() => parseLocalIso("2026-04-31T20:00", PARIS)).toThrow(RangeError);
		expect(() => parseLocalIso("2026-02-29T20:00", PARIS)).toThrow(RangeError);
		expect(toLocalIso(parseLocalIso("2028-02-29T20:00", PARIS), PARIS)).toBe(
			"2028-02-29T20:00",
		);
		expect(() => addDays("2026-02-30", 1)).toThrow(RangeError);
		expect(() => daysBetween("2026-02-28", "2026-02-31")).toThrow(RangeError);
		expect(() => localDateTime("2026-06-31", 600, PARIS)).toThrow(
			'"2026-06-31" is not a valid date',
		);
	});

	it("tells a day of the calendar from a date-shaped string", () => {
		expect(isCalendarDate("2026-02-28")).toBe(true);
		expect(isCalendarDate("2028-02-29")).toBe(true);
		expect(isCalendarDate("2026-02-29")).toBe(false);
		expect(isCalendarDate("2026-02-30")).toBe(false);
		expect(isCalendarDate("2026-13-01")).toBe(false);
		expect(isCalendarDate("2026-00-10")).toBe(false);
		expect(isCalendarDate("2026-1-10")).toBe(false);
		expect(isCalendarDate("2026-10-11T13:00")).toBe(false);
	});

	it("tells an IANA time zone from a typo", () => {
		expect(isTimeZone("Europe/Paris")).toBe(true);
		expect(isTimeZone("UTC")).toBe(true);
		expect(isTimeZone("Mars/Olympus")).toBe(false);
		expect(isTimeZone("")).toBe(false);
	});

	it("counts days on the calendar", () => {
		expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
		expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
		expect(daysBetween("2026-10-09", "2026-10-11")).toBe(2);
		expect(daysBetween("2026-10-11", "2026-10-09")).toBe(-2);
	});
});

describe("availability", () => {
	const around = (from: string, to: string) =>
		[parseLocalIso(from, PARIS), parseLocalIso(to, PARIS)] as const;
	const local = (i: { start: number; end: number }) => [
		toLocalIso(i.start, PARIS),
		toLocalIso(i.end, PARIS),
	];

	it("reads the daily ranges", () => {
		const [from, to] = around("2026-10-10T00:00", "2026-10-11T23:00");
		const intervals = availableIntervals(
			{
				daily: [
					{ start: "08:00", end: "12:00" },
					{ start: "14:00", end: "18:00" },
				],
			},
			PARIS,
			from,
			to,
		);
		expect(intervals.map(local)).toContainEqual([
			"2026-10-10T08:00",
			"2026-10-10T12:00",
		]);
		expect(intervals.map(local)).toContainEqual([
			"2026-10-11T14:00",
			"2026-10-11T18:00",
		]);
	});

	it("lets a date override a weekday override the daily ranges", () => {
		const [from, to] = around("2026-10-10T00:00", "2026-10-12T23:00");
		const intervals = availableIntervals(
			{
				daily: [{ start: "08:00", end: "09:00" }],
				weekdays: { sun: [{ start: "10:00", end: "11:00" }] },
				dates: { "2026-10-12": [{ start: "12:00", end: "13:00" }] },
			},
			PARIS,
			from,
			to,
		);
		const seen = intervals.map(local);
		expect(seen).toContainEqual(["2026-10-10T08:00", "2026-10-10T09:00"]);
		expect(seen).toContainEqual(["2026-10-11T10:00", "2026-10-11T11:00"]);
		expect(seen).not.toContainEqual(["2026-10-11T08:00", "2026-10-11T09:00"]);
		expect(seen).toContainEqual(["2026-10-12T12:00", "2026-10-12T13:00"]);
		expect(seen).not.toContainEqual(["2026-10-12T08:00", "2026-10-12T09:00"]);
	});

	it("reads an empty list as not available that day", () => {
		const [from, to] = around("2026-10-10T00:00", "2026-10-12T23:00");
		const intervals = availableIntervals(
			{ daily: [{ start: "08:00", end: "09:00" }], weekdays: { sun: [] } },
			PARIS,
			from,
			to,
		);
		expect(
			intervals.map(local).some(([s]) => s!.startsWith("2026-10-11")),
		).toBe(false);
	});

	it("runs a range past midnight, and joins it to the next day's", () => {
		const [from, to] = around("2026-10-10T00:00", "2026-10-11T23:00");
		const intervals = availableIntervals(
			{ daily: [{ start: "22:00", end: "02:00" }] },
			PARIS,
			from,
			to,
		);
		expect(intervals.map(local)).toContainEqual([
			"2026-10-10T22:00",
			"2026-10-11T02:00",
		]);
	});

	it("merges overlapping spans and finds the gaps", () => {
		expect(
			mergeIntervals([
				{ start: 5, end: 8 },
				{ start: 0, end: 3 },
				{ start: 2, end: 6 },
			]),
		).toEqual([{ start: 0, end: 8 }]);
		expect(
			gapsBetween(
				[
					{ start: 2, end: 4 },
					{ start: 6, end: 7 },
				],
				0,
				10,
			),
		).toEqual([
			{ start: 0, end: 2 },
			{ start: 4, end: 6 },
			{ start: 7, end: 10 },
		]);
	});
});
