/*
 * Calendar arithmetic for the projection, with no date library and no
 * dependency on the machine's time zone: instants are whole or fractional
 * minutes since the Unix epoch (UTC), and local time is only ever read with
 * `Intl.DateTimeFormat` and an explicit IANA `timeZone`.
 */

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;

export const WEEKDAYS = [
	"mon",
	"tue",
	"wed",
	"thu",
	"fri",
	"sat",
	"sun",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export interface LocalTime {
	/** "2026-10-11" */
	date: string;
	/** Minutes since local midnight, 0 to 1439. */
	minuteOfDay: number;
	weekday: Weekday;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Whether `zone` is an IANA time zone this runtime knows ("Europe/Paris"). */
export function isTimeZone(zone: string): boolean {
	try {
		formatterFor(zone);
		return true;
	} catch {
		return false;
	}
}

/** Throws a `RangeError` naming the zone when it is not a valid IANA zone. */
function formatterFor(timeZone: string): Intl.DateTimeFormat {
	let formatter = formatters.get(timeZone);
	if (!formatter) {
		try {
			formatter = new Intl.DateTimeFormat("en-US", {
				timeZone,
				hourCycle: "h23",
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
				weekday: "short",
			});
		} catch {
			throw new RangeError(`Unknown time zone "${timeZone}"`);
		}
		formatters.set(timeZone, formatter);
	}
	return formatter;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

interface Parts {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	weekday: Weekday;
}

function partsOf(utcMinutes: number, timeZone: string): Parts {
	const found: Record<string, string> = {};
	for (const part of formatterFor(timeZone).formatToParts(
		new Date(Math.floor(utcMinutes) * MS_PER_MINUTE),
	)) {
		found[part.type] = part.value;
	}
	return {
		year: Number(found.year),
		month: Number(found.month),
		day: Number(found.day),
		hour: Number(found.hour),
		minute: Number(found.minute),
		weekday: found.weekday!.slice(0, 3).toLowerCase() as Weekday,
	};
}

/** The local date, time of day and weekday at an instant. */
export function toLocal(utcMinutes: number, timeZone: string): LocalTime {
	const p = partsOf(utcMinutes, timeZone);
	return {
		date: `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`,
		minuteOfDay: p.hour * 60 + p.minute,
		weekday: p.weekday,
	};
}

/** "2026-10-11T13:00", the local time at an instant. */
export function toLocalIso(utcMinutes: number, timeZone: string): string {
	const local = toLocal(utcMinutes, timeZone);
	return `${local.date}T${pad(Math.floor(local.minuteOfDay / 60))}:${pad(local.minuteOfDay % 60)}`;
}

/** "2026-10-11T11:00:00Z", an instant. */
export function toUtcIso(utcMinutes: number): string {
	return new Date(Math.round(utcMinutes) * MS_PER_MINUTE)
		.toISOString()
		.replace(".000Z", "Z");
}

const LOCAL_ISO = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days in a month (1-12) of a year, leap years included. */
const daysInMonth = (year: number, month: number) =>
	new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Whether a year, month (1-12) and day name a day that exists. */
const isRealDay = (year: number, month: number, day: number) =>
	month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);

/**
 * Whether "YYYY-MM-DD" names a day of the calendar: "2026-02-30" has the shape
 * of a date but is not one, and would otherwise roll over to March 2.
 */
export function isCalendarDate(value: string): boolean {
	const m = DATE_ONLY.exec(value);
	return m !== null && isRealDay(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** The year, month and day of "YYYY-MM-DD", refusing a day that does not exist. */
function dateParts(date: string): [number, number, number] {
	const m = DATE_ONLY.exec(date);
	const parts = m?.slice(1).map(Number) as [number, number, number] | undefined;
	if (!parts || !isRealDay(...parts)) {
		throw new RangeError(`"${date}" is not a valid date`);
	}
	return parts;
}

/** Minutes since the epoch of a local wall-clock reading read as if it were UTC. */
function wallClockMinutes(
	year: number,
	month: number,
	day: number,
	minuteOfDay: number,
): number {
	return Date.UTC(year, month - 1, day) / MS_PER_MINUTE + minuteOfDay;
}

/** Offset of the zone from UTC at an instant, in minutes. */
function offsetAt(utcMinutes: number, timeZone: string): number {
	const p = partsOf(utcMinutes, timeZone);
	const local = wallClockMinutes(
		p.year,
		p.month,
		p.day,
		p.hour * 60 + p.minute,
	);
	return local - Math.floor(utcMinutes);
}

/**
 * The instant of a local wall-clock reading. A time skipped by the clocks
 * going forward becomes the next valid one (02:30 that does not exist reads as
 * 03:30); a time that happens twice, when they go back, is the first one.
 */
function localToUtc(
	year: number,
	month: number,
	day: number,
	minuteOfDay: number,
	timeZone: string,
): number {
	const wall = wallClockMinutes(year, month, day, minuteOfDay);
	const before = offsetAt(wall - MINUTES_PER_DAY, timeZone);
	const after = offsetAt(wall + MINUTES_PER_DAY, timeZone);
	const candidates = [wall - before, wall - after].filter(
		(instant) => offsetAt(instant, timeZone) === wall - instant,
	);
	// No candidate: the reading falls in the gap. The offset in force before it
	// puts it just after the gap.
	return candidates.length > 0 ? Math.min(...candidates) : wall - before;
}

/** Parses "2026-10-11T13:00" (a space also works) as a local time in the zone. */
export function parseLocalIso(value: string, timeZone: string): number {
	const m = LOCAL_ISO.exec(value);
	if (!m) {
		throw new RangeError(
			`Expected a local date-time like "2026-10-11T13:00", got "${value}"`,
		);
	}
	const [year, month, day, hour, minute] = m.slice(1).map(Number) as [
		number,
		number,
		number,
		number,
		number,
	];
	if (hour > 23 || minute > 59 || !isRealDay(year, month, day)) {
		throw new RangeError(`"${value}" is not a valid date-time`);
	}
	return localToUtc(year, month, day, hour * 60 + minute, timeZone);
}

/**
 * An ISO 8601 instant with its zone: date, `T` or a space, hours and minutes,
 * optional seconds and fraction, then `Z`, `+HH:MM` or `+HHMM`.
 */
const INSTANT =
	/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:Z|([+-])(\d{2}):?(\d{2}))$/;

/** Ends like an instant that carries its zone: `Z` or an offset. */
const ZONE_SUFFIX = /(Z|[+-]\d{2}:?\d{2})$/;

/** 400 Gregorian years, a whole number of days: shifts years 0-99 past `Date.UTC`'s 1900 mapping. */
const MS_PER_400_YEARS = 146_097 * MINUTES_PER_DAY * MS_PER_MINUTE;

/** Reads an ISO instant with `Z` or an offset, to the millisecond, refusing what the calendar has not. */
function parseZonedIso(value: string): number {
	const m = INSTANT.exec(value);
	if (!m) {
		throw new RangeError(
			`Expected an instant like "2026-10-11T11:00:00Z" or "2026-10-11T13:00+02:00", got "${value}"`,
		);
	}
	const [year, month, day, hour, minute] = m.slice(1, 6).map(Number) as [
		number,
		number,
		number,
		number,
		number,
	];
	const second = Number(m[6] ?? 0);
	const ms = Number(`${m[7] ?? ""}000`.slice(0, 3));
	const sign = m[8] === "-" ? -1 : 1;
	const offsetHour = Number(m[9] ?? 0);
	const offsetMinute = Number(m[10] ?? 0);
	if (
		hour > 23 ||
		minute > 59 ||
		second > 59 ||
		offsetHour > 23 ||
		offsetMinute > 59 ||
		!isRealDay(year, month, day)
	) {
		throw new RangeError(`"${value}" is not a valid instant`);
	}
	const minutes = hour * 60 + minute - sign * (offsetHour * 60 + offsetMinute);
	const total =
		Date.UTC(year + 400, month - 1, day) -
		MS_PER_400_YEARS +
		(minutes * 60 + second) * 1000 +
		ms;
	return total / MS_PER_MINUTE;
}

/**
 * Parses an instant: an ISO date-time with `Z` or an offset, or, without
 * either, a local time in the zone. Seconds and a fraction are allowed only
 * with `Z` or an offset; a day the month does not have, a 24:00 or an
 * incomplete date are refused rather than rolled over.
 */
export function parseInstant(value: string, timeZone: string): number {
	return ZONE_SUFFIX.test(value)
		? parseZonedIso(value)
		: parseLocalIso(value, timeZone);
}

/** The instant of a local time of day ("08:00", or minutes) on a local date. */
export function localDateTime(
	date: string,
	minuteOfDay: number,
	timeZone: string,
): number {
	const [year, month, day] = dateParts(date);
	return localToUtc(year, month, day, minuteOfDay, timeZone);
}

/** The local date `days` after `date` (negative: before), as "YYYY-MM-DD". */
export function addDays(date: string, days: number): string {
	const [year, month, day] = dateParts(date);
	const shifted = new Date(Date.UTC(year, month - 1, day + days));
	return `${pad(shifted.getUTCFullYear(), 4)}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Whole local days from `from` to `to` (both "YYYY-MM-DD"). */
export function daysBetween(from: string, to: string): number {
	const ms = (date: string) => {
		const [year, month, day] = dateParts(date);
		return Date.UTC(year, month - 1, day);
	};
	return Math.round((ms(to) - ms(from)) / (MINUTES_PER_DAY * MS_PER_MINUTE));
}

/** "08:00" to minutes since midnight. */
export function parseClock(value: string): number {
	const m = /^(\d{1,2}):(\d{2})$/.exec(value);
	if (!m) throw new RangeError(`Expected a time like "08:00", got "${value}"`);
	const minutes = Number(m[1]) * 60 + Number(m[2]);
	if (Number(m[1]) > 24 || Number(m[2]) > 59 || minutes > 1440) {
		throw new RangeError(`"${value}" is not a valid time of day`);
	}
	return minutes;
}
