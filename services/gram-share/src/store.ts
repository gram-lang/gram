import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { toBase64Url } from "./validate";

export const DEFAULT_MAX_ENTRIES = 50_000;
export const DEFAULT_DAILY_CREATION_CAP = 2_000;

const ACCESS_TOUCH_INTERVAL_SEC = 86_400; // Update last_accessed_at at most once per day
const ID_BYTES = 8; // 8 bytes -> 11 base64url chars (~64 bits entropy), sliced to 10 chars (60 bits)
const ID_LENGTH = 10;

export const SHARE_ID_RE = /^[A-Za-z0-9_-]{8,16}$/;

export interface ShareStoreOptions {
	dbPath: string;
	maxEntries?: number;
	dailyCreationCap?: number;
	now?: () => number;
}

export type PutResult =
	| { ok: true; id: string; created: boolean }
	| { ok: false; reason: "daily_cap" };

export class ShareStore {
	private readonly db: Database;
	private readonly maxEntries: number;
	private readonly dailyCreationCap: number;
	private readonly now: () => number;

	constructor(options: ShareStoreOptions) {
		this.db = new Database(options.dbPath, { create: true });
		this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
		this.dailyCreationCap =
			options.dailyCreationCap ?? DEFAULT_DAILY_CREATION_CAP;
		this.now = options.now ?? (() => Math.floor(Date.now() / 1000));

		this.db.run("PRAGMA journal_mode = WAL;");
		this.db.run("PRAGMA synchronous = NORMAL;");
		this.db.run(`
			CREATE TABLE IF NOT EXISTS shares (
				id TEXT PRIMARY KEY,
				payload BLOB NOT NULL,
				created_at INTEGER NOT NULL,
				last_accessed_at INTEGER NOT NULL
			);
		`);
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_shares_last_accessed
			ON shares(last_accessed_at ASC);
		`);
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_shares_created_at
			ON shares(created_at ASC);
		`);
	}

	/** Derives a deterministic 10-char base64url ID from the canonical JSON. */
	private deriveId(canonicalJson: string): string {
		const digest = createHash("sha256").update(canonicalJson, "utf-8").digest();
		return toBase64Url(digest.subarray(0, ID_BYTES)).slice(0, ID_LENGTH);
	}

	/**
	 * Stores a validated payload under its content-addressed ID.
	 * Deduplicates identical payloads without counting toward the daily cap.
	 * Evicts least-recently-accessed entries when `maxEntries` is exceeded.
	 */
	put(canonicalJson: string, compressed: Uint8Array): PutResult {
		const id = this.deriveId(canonicalJson);
		const nowSec = this.now();

		const existing = this.db
			.query<{ id: string; last_accessed_at: number }, [string]>(
				"SELECT id, last_accessed_at FROM shares WHERE id = ?",
			)
			.get(id);

		if (existing) {
			if (nowSec - existing.last_accessed_at >= ACCESS_TOUCH_INTERVAL_SEC) {
				this.db.run("UPDATE shares SET last_accessed_at = ? WHERE id = ?", [
					nowSec,
					id,
				]);
			}
			return { ok: true, id, created: false };
		}

		// Enforce global daily creation cap to protect disk/CPU from distributed spam.
		const dayCutoff = nowSec - 86_400;
		const createdToday =
			this.db
				.query<{ count: number }, [number]>(
					"SELECT COUNT(*) AS count FROM shares WHERE created_at >= ?",
				)
				.get(dayCutoff)?.count ?? 0;

		if (createdToday >= this.dailyCreationCap) {
			return { ok: false, reason: "daily_cap" };
		}

		const insertTx = this.db.transaction(() => {
			this.db.run(
				"INSERT OR IGNORE INTO shares (id, payload, created_at, last_accessed_at) VALUES (?, ?, ?, ?)",
				[id, compressed, nowSec, nowSec],
			);

			const total =
				this.db
					.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM shares")
					.get()?.count ?? 0;

			const excess = total - this.maxEntries;
			if (excess > 0) {
				this.db.run(
					`DELETE FROM shares WHERE id IN (
						SELECT id FROM shares ORDER BY last_accessed_at ASC, created_at ASC LIMIT ?
					)`,
					[excess],
				);
			}
		});
		insertTx();

		return { ok: true, id, created: true };
	}

	/** Fetches a payload by ID and refreshes `last_accessed_at` at most once/day. */
	get(id: string): Uint8Array | null {
		if (!SHARE_ID_RE.test(id)) return null;
		const row = this.db
			.query<{ payload: Uint8Array; last_accessed_at: number }, [string]>(
				"SELECT payload, last_accessed_at FROM shares WHERE id = ?",
			)
			.get(id);
		if (!row) return null;

		const nowSec = this.now();
		if (nowSec - row.last_accessed_at >= ACCESS_TOUCH_INTERVAL_SEC) {
			this.db.run("UPDATE shares SET last_accessed_at = ? WHERE id = ?", [
				nowSec,
				id,
			]);
		}
		return new Uint8Array(row.payload);
	}

	count(): number {
		return (
			this.db
				.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM shares")
				.get()?.count ?? 0
		);
	}

	close(): void {
		this.db.close();
	}
}
