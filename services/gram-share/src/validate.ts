import { deflateRawSync, inflateRawSync } from "node:zlib";

export const MAX_COMPRESSED_CHARS = 32 * 1024;
export const MAX_DECOMPRESSED_BYTES = 128 * 1024;

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const SAFE_KEY_RE = /^[a-zA-Z0-9_-]{1,48}$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ALLOWED_TOP_KEYS = new Set([
	"c",
	"f",
	"fs",
	"e",
	"a",
	"out",
	"fmt",
	"sc",
	"st",
	"pl",
	"opt",
	"db",
	"dbp",
]);
const ALLOWED_WEEKDAYS = new Set([
	"mon",
	"tue",
	"wed",
	"thu",
	"fri",
	"sat",
	"sun",
]);

export type ValidationResult =
	| { ok: true; canonicalJson: string; compressed: Uint8Array }
	| { ok: false; status: 400 | 413; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

function hasForbiddenKeysDeep(value: unknown, depth = 0): boolean {
	if (depth > 10) return true;
	if (Array.isArray(value)) {
		return value.some((item) => hasForbiddenKeysDeep(item, depth + 1));
	}
	if (typeof value === "object" && value !== null) {
		for (const key of Object.keys(value)) {
			if (FORBIDDEN_KEYS.has(key)) return true;
			if (
				hasForbiddenKeysDeep((value as Record<string, unknown>)[key], depth + 1)
			) {
				return true;
			}
		}
	}
	return false;
}

export function fromBase64Url(encoded: string): Uint8Array | null {
	if (!encoded || !BASE64URL_RE.test(encoded)) return null;
	const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
	const pad = (4 - (base64.length % 4)) % 4;
	try {
		return new Uint8Array(Buffer.from(base64 + "=".repeat(pad), "base64"));
	} catch {
		return null;
	}
}

export function toBase64Url(bytes: Uint8Array): string {
	return Buffer.from(bytes)
		.toString("base64")
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

function isShortString(value: unknown, maxLen: number): value is string {
	return typeof value === "string" && value.length <= maxLen;
}

function validateScale(sc: unknown): boolean {
	if (!isPlainObject(sc)) return false;
	const keys = Object.keys(sc);
	if (keys.length === 1 && keys[0] === "f") {
		return isShortString(sc.f, 32) && sc.f.trim().length > 0;
	}
	if (keys.every((k) => k === "id" || k === "q" || k === "u")) {
		if (!isShortString(sc.id, 128) || sc.id.length === 0) return false;
		if (typeof sc.q !== "number" || !Number.isFinite(sc.q) || sc.q <= 0) {
			return false;
		}
		if (sc.u !== undefined && !isShortString(sc.u, 32)) return false;
		return true;
	}
	return false;
}

function validatePlan(pl: unknown): boolean {
	if (!isPlainObject(pl)) return false;
	const allowed = new Set(["s", "tz", "from", "to", "cw", "wd"]);
	for (const key of Object.keys(pl)) {
		if (!allowed.has(key)) return false;
	}
	if (pl.s !== undefined && !isShortString(pl.s, 64)) return false;
	if (pl.tz !== undefined && !isShortString(pl.tz, 64)) return false;
	if (pl.from !== undefined && !isShortString(pl.from, 16)) return false;
	if (pl.to !== undefined && !isShortString(pl.to, 16)) return false;
	if (pl.cw !== undefined && typeof pl.cw !== "boolean") return false;
	if (pl.wd !== undefined) {
		if (!isPlainObject(pl.wd)) return false;
		for (const [day, entry] of Object.entries(pl.wd)) {
			if (!ALLOWED_WEEKDAYS.has(day)) return false;
			if (!isPlainObject(entry)) return false;
			const entryKeys = Object.keys(entry);
			if (
				entryKeys.some((k) => k !== "enabled" && k !== "from" && k !== "to")
			) {
				return false;
			}
			if (typeof entry.enabled !== "boolean") return false;
			if (!isShortString(entry.from, 16) || !isShortString(entry.to, 16)) {
				return false;
			}
		}
	}
	return true;
}

function validateOpt(opt: unknown): boolean {
	if (!isPlainObject(opt)) return false;
	const entries = Object.entries(opt);
	if (entries.length > 32) return false;
	for (const [key, val] of entries) {
		if (!SAFE_KEY_RE.test(key)) return false;
		if (typeof val !== "boolean" && !isShortString(val, 128)) return false;
	}
	return true;
}

function validateDbPatch(dbp: unknown): boolean {
	if (!isPlainObject(dbp)) return false;
	for (const key of Object.keys(dbp)) {
		if (key !== "s" && key !== "d") return false;
	}
	if (dbp.s !== undefined) {
		if (!isPlainObject(dbp.s)) return false;
		const entries = Object.entries(dbp.s);
		if (entries.length > 500) return false;
		for (const [key, val] of entries) {
			if (!isShortString(key, 128) || !isPlainObject(val)) return false;
		}
	}
	if (dbp.d !== undefined) {
		if (!Array.isArray(dbp.d) || dbp.d.length > 500) return false;
		for (const item of dbp.d) {
			if (!isShortString(item, 128) || item.length === 0) return false;
		}
	}
	return dbp.s !== undefined || dbp.d !== undefined;
}

function validateSharePayloadObject(raw: unknown): boolean {
	if (!isPlainObject(raw)) return false;
	if (hasForbiddenKeysDeep(raw)) return false;

	for (const key of Object.keys(raw)) {
		if (!ALLOWED_TOP_KEYS.has(key)) return false;
	}

	const hasSingle = typeof raw.c === "string";
	const hasMulti = raw.fs !== undefined;
	if (hasSingle === hasMulti) return false;

	if (hasSingle) {
		if (raw.f !== undefined && (!isShortString(raw.f, 256) || !raw.f.trim())) {
			return false;
		}
		if (raw.e !== undefined || raw.a !== undefined) return false;
	} else {
		if (!isPlainObject(raw.fs)) return false;
		const fileEntries = Object.entries(raw.fs);
		if (fileEntries.length === 0 || fileEntries.length > 50) return false;
		for (const [path, content] of fileEntries) {
			if (!isShortString(path, 256) || !path.trim()) return false;
			if (typeof content !== "string") return false;
		}
		if (raw.e !== undefined && !isShortString(raw.e, 256)) return false;
		if (raw.a !== undefined && !isShortString(raw.a, 256)) return false;
		if (raw.f !== undefined) return false;
	}

	if (raw.out !== undefined && !isShortString(raw.out, 64)) return false;
	if (raw.fmt !== undefined && !isShortString(raw.fmt, 32)) return false;
	if (raw.sc !== undefined && !validateScale(raw.sc)) return false;
	if (raw.st !== undefined) {
		if (!Array.isArray(raw.st) || raw.st.length > 50) return false;
		for (const uri of raw.st) {
			if (!isShortString(uri, 256) || !uri.trim()) return false;
		}
	}
	if (raw.pl !== undefined && !validatePlan(raw.pl)) return false;
	if (raw.opt !== undefined && !validateOpt(raw.opt)) return false;
	if (raw.db !== undefined && typeof raw.db !== "string") return false;
	if (raw.dbp !== undefined && !validateDbPatch(raw.dbp)) return false;
	if (raw.db !== undefined && raw.dbp !== undefined) return false;

	return true;
}

/**
 * Validates a base64url(deflate-raw(JSON)) `SharePayloadV1` string:
 * enforces compressed and decompressed byte caps, strict key/type whitelist,
 * and returns normalized canonical JSON + re-compressed bytes.
 */
export function validateEncodedPayload(
	encoded: unknown,
	limits: {
		maxCompressedChars?: number;
		maxDecompressedBytes?: number;
	} = {},
): ValidationResult {
	const maxCompressed = limits.maxCompressedChars ?? MAX_COMPRESSED_CHARS;
	const maxDecompressed = limits.maxDecompressedBytes ?? MAX_DECOMPRESSED_BYTES;

	if (typeof encoded !== "string" || encoded.length === 0) {
		return { ok: false, status: 400, error: "Missing payload." };
	}
	if (encoded.length > maxCompressed) {
		return { ok: false, status: 413, error: "Payload too large." };
	}

	const rawBytes = fromBase64Url(encoded);
	if (!rawBytes) {
		return { ok: false, status: 400, error: "Invalid base64url payload." };
	}

	let inflated: Buffer;
	try {
		inflated = inflateRawSync(rawBytes, {
			maxOutputLength: maxDecompressed,
		});
	} catch (err) {
		const code = (err as NodeJS.ErrnoException)?.code;
		if (code === "ERR_BUFFER_TOO_LARGE") {
			return {
				ok: false,
				status: 413,
				error: "Decompressed payload too large.",
			};
		}
		return { ok: false, status: 400, error: "Invalid deflate-raw stream." };
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(inflated.toString("utf-8"));
	} catch {
		return { ok: false, status: 400, error: "Payload is not valid JSON." };
	}

	if (!validateSharePayloadObject(parsed)) {
		return { ok: false, status: 400, error: "Invalid share payload schema." };
	}

	const canonicalJson = JSON.stringify(parsed);
	const compressed = new Uint8Array(
		deflateRawSync(Buffer.from(canonicalJson, "utf-8")),
	);
	return { ok: true, canonicalJson, compressed };
}
