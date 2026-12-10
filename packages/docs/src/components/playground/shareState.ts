import type { IngredientData } from "@gram-lang/analyzer";
import type { MiseEnPlaceMode, RestChoice } from "@gram-lang/kitchen";
import { type Format, SETTINGS, VIEW_SETTINGS } from "@gram-lang/renderer";
import { WEEKDAYS, type Weekday } from "@gram-lang/scheduler";
import { INITIAL_OUTPUT_ID, formatFor, outputById } from "./outputs";
import type { DayAvailability, PlanSettings } from "./planSettings";
import {
	OPTION_SETTING_KEYS,
	type PlaygroundOptions,
	defaultOptions,
} from "./settingsStorage";

export const SHARE_DEFAULT_FILE = "/recipe.gram";
export const LONG_URL_THRESHOLD_BYTES = 8 * 1024;
export const SHARE_SHORT_ID_RE = /^[A-Za-z0-9_-]{8,16}$/;
export const SHARE_DEMO_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const DEFAULT_SHARE_ENDPOINT = "/api/share";

const MAX_ENCODED_CHARS = 256 * 1024;
const MAX_DECOMPRESSED_BYTES = 512 * 1024;
const DEFAULT_PLAN_FROM = "08:00";
const DEFAULT_PLAN_TO = "22:00";

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const WEEKDAY_SET = new Set<string>(WEEKDAYS);

export interface DatabasePatch {
	s?: Record<string, IngredientData>;
	d?: string[];
}

export type ShareScalePayload =
	| { f: string }
	| { id: string; q: number; u?: string };

export interface SharePlanPayload {
	s?: string;
	tz?: string;
	from?: string;
	to?: string;
	cw?: boolean;
	wd?: Partial<Record<Weekday, DayAvailability>>;
}

export interface SharePayloadV1 {
	c?: string;
	f?: string;
	fs?: Record<string, string>;
	e?: string;
	a?: string;
	out?: string;
	fmt?: Format;
	sc?: ShareScalePayload;
	st?: string[];
	pl?: SharePlanPayload;
	opt?: Record<string, unknown>;
	db?: string;
	dbp?: DatabasePatch;
}

export interface PlaygroundShareState {
	files: ReadonlyMap<string, string>;
	entryFile: string;
	activeFile: string;
	outputId?: string;
	format?: Format;
	scale?: {
		factorString: string;
		targetId: string | null;
		targetQty: number | null;
		targetUnit: string;
	};
	stockedUris?: ReadonlySet<string> | readonly string[];
	plan?: PlanSettings;
	options?: Partial<PlaygroundOptions>;
	schedule?: MiseEnPlaceMode;
	rests?: RestChoice;
	databaseDirty?: boolean;
	database?: Record<string, IngredientData>;
	databaseSource?: string | null;
	databaseError?: string | null;
}

export interface DecodedPlanState {
	serveAt: string;
	timeZone?: string;
	from: string;
	to: string;
	customWeekdays: boolean;
	weekdays?: Partial<Record<Weekday, DayAvailability>>;
}

export type DecodedDatabaseState =
	| { kind: "default" }
	| { kind: "raw"; source: string }
	| { kind: "patch"; patch: DatabasePatch };

export interface DecodedV1State {
	files: Map<string, string>;
	entryFile: string;
	activeFile: string;
	outputId: string;
	format: Format;
	scale: {
		factorString: string;
		targetId: string | null;
		targetQty: number | null;
		targetUnit: string;
	};
	stockedUris: string[];
	plan: DecodedPlanState | null;
	options: PlaygroundOptions;
	schedule: MiseEnPlaceMode;
	rests: RestChoice;
	database: DecodedDatabaseState;
}

export type DecodedHash =
	| { kind: "none" }
	| { kind: "example"; id: string; view?: string }
	| { kind: "demo"; id: string }
	| { kind: "short"; id: string }
	| { kind: "v1"; state: DecodedV1State }
	| { kind: "invalid" };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeUri(uri: string): string {
	const trimmed = uri.trim();
	if (!trimmed) return SHARE_DEFAULT_FILE;
	return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

function deepEqual(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (typeof a !== typeof b || a === null || b === null) return false;
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
			return false;
		}
		for (let i = 0; i < a.length; i++) {
			if (!deepEqual(a[i], b[i])) return false;
		}
		return true;
	}
	if (typeof a === "object" && typeof b === "object") {
		const recA = a as Record<string, unknown>;
		const recB = b as Record<string, unknown>;
		const keysA = Object.keys(recA).filter((k) => recA[k] !== undefined);
		const keysB = Object.keys(recB).filter((k) => recB[k] !== undefined);
		if (keysA.length !== keysB.length) return false;
		for (const key of keysA) {
			if (!Object.hasOwn(recB, key)) return false;
			if (!deepEqual(recA[key], recB[key])) return false;
		}
		return true;
	}
	return false;
}

/**
 * Computes a minimal delta patch (`s` set/updated, `d` deleted) between
 * `current` and `base`. Returns `null` when both databases are semantically identical.
 */
export function computeDatabasePatch(
	current: Record<string, IngredientData>,
	base: Record<string, IngredientData>,
): DatabasePatch | null {
	const set: Record<string, IngredientData> = {};
	const deleted: string[] = [];

	for (const [key, value] of Object.entries(current)) {
		if (!Object.hasOwn(base, key) || !deepEqual(value, base[key])) {
			set[key] = value;
		}
	}

	for (const key of Object.keys(base)) {
		if (!Object.hasOwn(current, key)) {
			deleted.push(key);
		}
	}
	deleted.sort();

	const hasSet = Object.keys(set).length > 0;
	const hasDeleted = deleted.length > 0;
	if (!hasSet && !hasDeleted) return null;

	const patch: DatabasePatch = {};
	if (hasSet) patch.s = set;
	if (hasDeleted) patch.d = deleted;
	return patch;
}

/** Applies a `DatabasePatch` on top of `base` without mutating `base`. */
export function applyDatabasePatch(
	base: Record<string, IngredientData>,
	patch: DatabasePatch,
): Record<string, IngredientData> {
	const next: Record<string, IngredientData> = { ...base };
	if (patch.d) {
		for (const key of patch.d) {
			delete next[key];
		}
	}
	if (patch.s) {
		for (const [key, value] of Object.entries(patch.s)) {
			next[key] = value;
		}
	}
	return next;
}

/**
 * Reconstructs `ingredients.yaml` text from the base YAML text and a delta patch
 * while preserving existing comments and formatting via `yaml`'s AST document API.
 */
export async function applyDatabasePatchToYaml(
	baseYaml: string,
	patch: DatabasePatch,
): Promise<string> {
	const { parseDocument } = await import("yaml");
	const doc = parseDocument(baseYaml);
	for (const key of patch.d ?? []) {
		doc.delete(key);
	}
	for (const [key, value] of Object.entries(patch.s ?? {})) {
		doc.set(key, value);
	}
	return doc.toString();
}

export interface BuildPayloadOptions {
	baseDatabase?: Record<string, IngredientData>;
	localTimeZone?: string;
}

/**
 * Builds a compact delta-only `SharePayloadV1` object from playground state.
 * Every field matching its default is omitted.
 */
export function buildSharePayload(
	state: PlaygroundShareState,
	opts: BuildPayloadOptions = {},
): SharePayloadV1 {
	const payload: SharePayloadV1 = {};

	// Files
	const entries = [...state.files.entries()];
	if (entries.length <= 1) {
		const [uri, content] = entries[0] ?? [SHARE_DEFAULT_FILE, ""];
		const normUri = normalizeUri(uri);
		payload.c = content;
		if (normUri !== SHARE_DEFAULT_FILE) {
			payload.f = normUri;
		}
	} else {
		const fs: Record<string, string> = {};
		for (const [uri, content] of entries) {
			fs[normalizeUri(uri)] = content;
		}
		const normEntry = normalizeUri(state.entryFile);
		const normActive = normalizeUri(state.activeFile);
		payload.fs = fs;
		payload.e = normEntry;
		if (normActive !== normEntry) {
			payload.a = normActive;
		}
	}

	// Output & format
	const outId = state.outputId ?? INITIAL_OUTPUT_ID;
	const outDef = outputById(outId);
	if (outDef && outId !== INITIAL_OUTPUT_ID) {
		payload.out = outId;
	}
	const defaultFmt = formatFor(outDef ?? outputById(INITIAL_OUTPUT_ID), "html");
	if (state.format && state.format !== defaultFmt) {
		payload.fmt = state.format;
	}

	// Scaling
	if (state.scale) {
		const { targetId, targetQty, targetUnit, factorString } = state.scale;
		if (targetId && targetQty !== null && Number.isFinite(targetQty)) {
			const sc: ShareScalePayload = { id: targetId, q: targetQty };
			if (targetUnit) sc.u = targetUnit;
			payload.sc = sc;
		} else if (factorString && factorString !== "100") {
			payload.sc = { f: factorString };
		}
	}

	// Stocked URIs
	if (state.stockedUris) {
		const list = [...new Set(state.stockedUris)].sort();
		if (list.length > 0) {
			payload.st = list;
		}
	}

	// Plan
	if (state.plan) {
		const p = state.plan;
		const hasServeAt = p.serveAt.trim() !== "";
		const hasFrom = Boolean(p.from && p.from !== DEFAULT_PLAN_FROM);
		const hasTo = Boolean(p.to && p.to !== DEFAULT_PLAN_TO);
		const hasWeekdays = Boolean(p.customWeekdays && p.weekdays);
		const hasCustomTz = Boolean(
			p.timeZone && opts.localTimeZone && p.timeZone !== opts.localTimeZone,
		);
		if (hasServeAt || hasFrom || hasTo || hasWeekdays || hasCustomTz) {
			const pl: SharePlanPayload = {};
			if (hasServeAt) pl.s = p.serveAt;
			if (p.timeZone && (hasServeAt || hasCustomTz)) pl.tz = p.timeZone;
			if (hasFrom) pl.from = p.from;
			if (hasTo) pl.to = p.to;
			if (hasWeekdays && p.weekdays) {
				pl.cw = true;
				pl.wd = p.weekdays;
			}
			payload.pl = pl;
		}
	}

	// Settings (derived automatically from renderer SETTINGS registry)
	const opt: Record<string, unknown> = {};
	for (const descriptor of SETTINGS) {
		const key = descriptor.key;
		let value: unknown;
		if (key === "miseEnPlace") {
			value = state.schedule;
		} else if (key === "rests") {
			value = state.rests;
		} else if (state.options) {
			value = (state.options as Record<string, unknown>)[key];
		}
		if (value !== undefined && value !== descriptor.default) {
			opt[key] = value;
		}
	}
	if (state.options?.bakersReference) {
		opt.bakersReference = state.options.bakersReference;
	}
	if (Object.keys(opt).length > 0) {
		payload.opt = opt;
	}

	// Ingredient database
	if (state.databaseDirty) {
		if (state.databaseError || state.database === undefined) {
			if (typeof state.databaseSource === "string") {
				payload.db = state.databaseSource;
			}
		} else {
			const patch = computeDatabasePatch(
				state.database,
				opts.baseDatabase ?? {},
			);
			if (patch) {
				const rawSource = state.databaseSource;
				if (
					typeof rawSource === "string" &&
					rawSource.length <= JSON.stringify(patch).length
				) {
					payload.db = rawSource;
				} else {
					payload.dbp = patch;
				}
			}
		}
	}

	return payload;
}

/** Validates and resolves a parsed JSON payload into a full `DecodedV1State`. */
export function parseSharePayload(raw: unknown): DecodedV1State | null {
	if (!isRecord(raw)) return null;

	// Files
	const files = new Map<string, string>();
	let entryFile: string;
	let activeFile: string;

	if (typeof raw.c === "string") {
		const uri =
			typeof raw.f === "string" && raw.f.trim()
				? normalizeUri(raw.f)
				: SHARE_DEFAULT_FILE;
		files.set(uri, raw.c);
		entryFile = uri;
		activeFile = uri;
	} else if (isRecord(raw.fs)) {
		for (const [key, val] of Object.entries(raw.fs)) {
			if (typeof val !== "string" || !key.trim()) return null;
			files.set(normalizeUri(key), val);
		}
		if (files.size === 0) return null;
		const firstKey = files.keys().next().value as string;
		const rawEntry =
			typeof raw.e === "string" && raw.e.trim()
				? normalizeUri(raw.e)
				: firstKey;
		entryFile = files.has(rawEntry) ? rawEntry : firstKey;
		const rawActive =
			typeof raw.a === "string" && raw.a.trim()
				? normalizeUri(raw.a)
				: entryFile;
		activeFile = files.has(rawActive) ? rawActive : entryFile;
	} else {
		return null;
	}

	// Output & format
	const candidateOut =
		typeof raw.out === "string" && outputById(raw.out)
			? raw.out
			: INITIAL_OUTPUT_ID;
	const outDef = outputById(candidateOut);
	const candidateFmt =
		typeof raw.fmt === "string" ? (raw.fmt as Format) : "html";
	const format = formatFor(outDef, candidateFmt);

	// Scaling
	const scale = {
		factorString: "100",
		targetId: null as string | null,
		targetQty: null as number | null,
		targetUnit: "",
	};
	if (isRecord(raw.sc)) {
		if (
			typeof raw.sc.id === "string" &&
			raw.sc.id.length > 0 &&
			typeof raw.sc.q === "number" &&
			Number.isFinite(raw.sc.q) &&
			raw.sc.q > 0
		) {
			scale.targetId = raw.sc.id;
			scale.targetQty = raw.sc.q;
			scale.targetUnit = typeof raw.sc.u === "string" ? raw.sc.u : "";
		} else if (typeof raw.sc.f === "string" && raw.sc.f.trim().length > 0) {
			const parsedFactor = Number.parseFloat(raw.sc.f);
			if (Number.isFinite(parsedFactor) && parsedFactor > 0) {
				scale.factorString = raw.sc.f.trim();
			}
		}
	}

	// Stocked URIs
	const stockedUris: string[] = [];
	if (Array.isArray(raw.st)) {
		for (const item of raw.st) {
			if (typeof item === "string" && item.trim()) {
				stockedUris.push(normalizeUri(item));
			}
		}
	}

	// Plan
	let plan: DecodedPlanState | null = null;
	if (isRecord(raw.pl)) {
		const serveAt = typeof raw.pl.s === "string" ? raw.pl.s : "";
		const timeZone =
			typeof raw.pl.tz === "string" && raw.pl.tz.trim()
				? raw.pl.tz.trim()
				: undefined;
		const from =
			typeof raw.pl.from === "string" && raw.pl.from
				? raw.pl.from
				: DEFAULT_PLAN_FROM;
		const to =
			typeof raw.pl.to === "string" && raw.pl.to ? raw.pl.to : DEFAULT_PLAN_TO;
		let weekdays: Partial<Record<Weekday, DayAvailability>> | undefined;
		if (isRecord(raw.pl.wd)) {
			const parsedDays: Partial<Record<Weekday, DayAvailability>> = {};
			for (const [day, entry] of Object.entries(raw.pl.wd)) {
				if (!WEEKDAY_SET.has(day) || !isRecord(entry)) continue;
				if (
					typeof entry.enabled === "boolean" &&
					typeof entry.from === "string" &&
					typeof entry.to === "string"
				) {
					parsedDays[day as Weekday] = {
						enabled: entry.enabled,
						from: entry.from,
						to: entry.to,
					};
				}
			}
			if (Object.keys(parsedDays).length > 0) {
				weekdays = parsedDays;
			}
		}
		const customWeekdays = Boolean(raw.pl.cw && weekdays);
		plan = {
			serveAt,
			...(timeZone && { timeZone }),
			from,
			to,
			customWeekdays,
			...(weekdays && { weekdays }),
		};
	}

	// Settings (validated via renderer SETTINGS registry)
	const options = defaultOptions();
	let schedule: MiseEnPlaceMode = VIEW_SETTINGS.miseEnPlace.default;
	let rests: RestChoice = VIEW_SETTINGS.rests.default;

	if (isRecord(raw.opt)) {
		for (const descriptor of SETTINGS) {
			if (!Object.hasOwn(raw.opt, descriptor.key)) {
				continue;
			}
			const parsed = descriptor.parse(raw.opt[descriptor.key]);
			if (descriptor.key === "miseEnPlace") {
				schedule = parsed as MiseEnPlaceMode;
			} else if (descriptor.key === "rests") {
				rests = parsed as RestChoice;
			} else if (
				(OPTION_SETTING_KEYS as readonly string[]).includes(descriptor.key)
			) {
				(options as unknown as Record<string, unknown>)[descriptor.key] =
					parsed;
			}
		}
		if (
			typeof raw.opt.bakersReference === "string" &&
			raw.opt.bakersReference.length > 0
		) {
			options.bakersReference = raw.opt.bakersReference;
		}
	}

	// Database
	let database: DecodedDatabaseState = { kind: "default" };
	if (typeof raw.db === "string") {
		database = { kind: "raw", source: raw.db };
	} else if (isRecord(raw.dbp)) {
		const patch: DatabasePatch = {};
		if (isRecord(raw.dbp.s)) {
			const set: Record<string, IngredientData> = {};
			for (const [key, val] of Object.entries(raw.dbp.s)) {
				if (isRecord(val)) {
					set[key] = val as IngredientData;
				}
			}
			if (Object.keys(set).length > 0) patch.s = set;
		}
		if (Array.isArray(raw.dbp.d)) {
			const del = raw.dbp.d.filter(
				(k): k is string => typeof k === "string" && k.length > 0,
			);
			if (del.length > 0) patch.d = del;
		}
		if (patch.s || patch.d) {
			database = { kind: "patch", patch };
		}
	}

	return {
		files,
		entryFile,
		activeFile,
		outputId: candidateOut,
		format,
		scale,
		stockedUris,
		plan,
		options,
		schedule,
		rests,
		database,
	};
}

/** Encodes raw bytes as base64url without padding. */
export function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	const chunkSize = 8192;
	for (let i = 0; i < bytes.length; i += chunkSize) {
		const slice = bytes.subarray(i, i + chunkSize);
		binary += String.fromCharCode(...slice);
	}
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

/** Decodes a base64url string into raw bytes, or `null` if invalid. */
export function fromBase64Url(encoded: string): Uint8Array | null {
	if (!encoded || encoded.length > MAX_ENCODED_CHARS) return null;
	if (!BASE64URL_RE.test(encoded)) return null;
	const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
	const pad = (4 - (base64.length % 4)) % 4;
	try {
		const binary = atob(base64 + "=".repeat(pad));
		const bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) {
			bytes[i] = binary.charCodeAt(i);
		}
		return bytes;
	} catch {
		return null;
	}
}

async function readStreamCapped(
	stream: ReadableStream<Uint8Array>,
	maxBytes: number,
): Promise<Uint8Array | null> {
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				return null;
			}
			chunks.push(value);
		}
	} catch {
		return null;
	}
	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

/** Compresses a UTF-8 JSON string using native `CompressionStream("deflate-raw")`. */
export async function compressPayload(json: string): Promise<string> {
	const input = new TextEncoder().encode(json);
	const cs = new CompressionStream("deflate-raw");
	const writer = cs.writable.getWriter();
	const writePromise = writer.write(input).then(() => writer.close());
	const compressed = await readStreamCapped(
		cs.readable,
		MAX_DECOMPRESSED_BYTES,
	);
	await writePromise;
	if (!compressed) {
		throw new Error("Payload exceeds maximum shareable size.");
	}
	return toBase64Url(compressed);
}

/** Decompresses a base64url `deflate-raw` string back into UTF-8 JSON, or `null` on error. */
export async function decompressPayload(
	encoded: string,
): Promise<string | null> {
	const bytes = fromBase64Url(encoded);
	if (!bytes) return null;
	try {
		const ds = new DecompressionStream("deflate-raw");
		const writer = ds.writable.getWriter();
		const readPromise = readStreamCapped(ds.readable, MAX_DECOMPRESSED_BYTES);
		const writePromise = writer
			.write(bytes as BufferSource)
			.then(() => writer.close())
			.catch(() => undefined);
		const [decompressed] = await Promise.all([readPromise, writePromise]);
		if (!decompressed) return null;
		return new TextDecoder("utf-8", { fatal: true }).decode(decompressed);
	} catch {
		return null;
	}
}

/** Encodes playground state into a `#v1=...` URL hash fragment. */
export async function encodeShareHash(
	state: PlaygroundShareState,
	opts: BuildPayloadOptions = {},
): Promise<string> {
	const payload = buildSharePayload(state, opts);
	const encoded = await compressPayload(JSON.stringify(payload));
	return `#v1=${encoded}`;
}

/**
 * Returns a short `#example=<id>` (with optional `&view=<outputId>`) hash when
 * the current playground state matches an unmodified preset example, or `null`
 * if files, settings, scaling, stock, plan, format, or database differ.
 */
export function buildExampleShareHash(
	exampleId: string,
	state: PlaygroundShareState,
	loadedExampleFiles: ReadonlyMap<string, string> | null,
	opts: BuildPayloadOptions = {},
): string | null {
	if (!exampleId || !loadedExampleFiles || loadedExampleFiles.size === 0) {
		return null;
	}
	if (state.files.size !== loadedExampleFiles.size) return null;
	for (const [uri, content] of loadedExampleFiles.entries()) {
		if (state.files.get(uri) !== content) return null;
	}
	if (state.activeFile !== state.entryFile) return null;

	const payload = buildSharePayload(state, opts);
	if (
		payload.fmt !== undefined ||
		payload.sc !== undefined ||
		payload.st !== undefined ||
		payload.pl !== undefined ||
		payload.opt !== undefined ||
		payload.db !== undefined ||
		payload.dbp !== undefined
	) {
		return null;
	}

	const params = new URLSearchParams();
	params.set("example", exampleId);
	if (payload.out) {
		params.set("view", payload.out);
	}
	return `#${params.toString()}`;
}

export interface ShortShareFetchOptions {
	endpoint?: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
}

/**
 * Persists a compressed `#v1=` payload via `POST /api/share` and returns the
 * 10-character short ID, or `null` when unavailable (offline, local dev, rate-limited).
 */
export async function createShortShare(
	encodedPayload: string,
	options: ShortShareFetchOptions = {},
): Promise<string | null> {
	const endpoint = options.endpoint ?? DEFAULT_SHARE_ENDPOINT;
	const fetchImpl = options.fetchImpl ?? globalThis.fetch;
	if (!fetchImpl) return null;
	try {
		const res = await fetchImpl(endpoint, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ payload: encodedPayload }),
			signal: AbortSignal.timeout(options.timeoutMs ?? 4000),
		});
		if (!res.ok) return null;
		const data = (await res.json()) as { id?: unknown };
		return typeof data?.id === "string" && SHARE_SHORT_ID_RE.test(data.id)
			? data.id
			: null;
	} catch {
		return null;
	}
}

/**
 * Resolves a short share ID via `GET /api/share/:id` and decodes its payload.
 */
export async function fetchShortShare(
	id: string,
	options: ShortShareFetchOptions = {},
): Promise<DecodedV1State | null> {
	if (!SHARE_SHORT_ID_RE.test(id)) return null;
	const endpoint = options.endpoint ?? DEFAULT_SHARE_ENDPOINT;
	const fetchImpl = options.fetchImpl ?? globalThis.fetch;
	if (!fetchImpl) return null;
	try {
		const res = await fetchImpl(`${endpoint}/${encodeURIComponent(id)}`, {
			signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
		});
		if (!res.ok) return null;
		const data = (await res.json()) as { payload?: unknown };
		if (typeof data?.payload !== "string") return null;
		const decoded = await decodeShareHash(`#v1=${data.payload}`);
		return decoded.kind === "v1" ? decoded.state : null;
	} catch {
		return null;
	}
}

/**
 * Loads a static build-time demo payload from `/examples/demos/:id.json`.
 */
export async function fetchDemoShare(
	id: string,
	options: {
		baseUrl?: string;
		timeoutMs?: number;
		fetchImpl?: typeof fetch;
	} = {},
): Promise<DecodedV1State | null> {
	if (!SHARE_DEMO_ID_RE.test(id)) return null;
	const base = options.baseUrl ?? "/";
	const normalizedBase = base.endsWith("/") ? base : `${base}/`;
	const fetchImpl = options.fetchImpl ?? globalThis.fetch;
	if (!fetchImpl) return null;
	try {
		const res = await fetchImpl(
			`${normalizedBase}examples/demos/${encodeURIComponent(id)}.json`,
			{ signal: AbortSignal.timeout(options.timeoutMs ?? 5000) },
		);
		if (!res.ok) return null;
		const data: unknown = await res.json();
		return parseSharePayload(data);
	} catch {
		return null;
	}
}

/** Decodes a URL hash fragment (`#s=...`, `#v1=...`, `#demo=...`, or `#example=...`). */
export async function decodeShareHash(hash: string): Promise<DecodedHash> {
	const trimmed = hash.trim();
	if (!trimmed || trimmed === "#") {
		return { kind: "none" };
	}
	const body = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
	if (!body) {
		return { kind: "none" };
	}

	if (body.startsWith("s=")) {
		const id = body.slice(2).trim();
		if (!SHARE_SHORT_ID_RE.test(id)) return { kind: "invalid" };
		return { kind: "short", id };
	}

	if (body.startsWith("v1=")) {
		const encoded = body.slice(3);
		const json = await decompressPayload(encoded);
		if (json === null) return { kind: "invalid" };
		let parsed: unknown;
		try {
			parsed = JSON.parse(json);
		} catch {
			return { kind: "invalid" };
		}
		const state = parseSharePayload(parsed);
		if (!state) return { kind: "invalid" };
		return { kind: "v1", state };
	}

	if (body.startsWith("demo=")) {
		const id = body.slice(5).trim();
		if (!SHARE_DEMO_ID_RE.test(id)) return { kind: "invalid" };
		return { kind: "demo", id };
	}

	if (body.startsWith("example=")) {
		const params = new URLSearchParams(body);
		const id = params.get("example")?.trim();
		if (!id) return { kind: "invalid" };
		const rawView = params.get("view")?.trim();
		const view = rawView && outputById(rawView) ? rawView : undefined;
		return { kind: "example", id, ...(view && { view }) };
	}

	return { kind: "invalid" };
}
