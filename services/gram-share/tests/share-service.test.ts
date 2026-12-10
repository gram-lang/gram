import { afterEach, describe, expect, it } from "bun:test";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { createShareHandler } from "../src/app";
import { ShareStore } from "../src/store";
import { fromBase64Url, toBase64Url } from "../src/validate";

function encodeJson(obj: unknown): string {
	return toBase64Url(deflateRawSync(Buffer.from(JSON.stringify(obj), "utf-8")));
}

const storesToClose: ShareStore[] = [];

function makeApp(options?: {
	maxEntries?: number;
	dailyCreationCap?: number;
	allowedOrigins?: string[];
	rateLimitPerMinute?: number;
	rateLimitPerHour?: number;
	now?: () => number;
}) {
	const store = new ShareStore({
		dbPath: ":memory:",
		maxEntries: options?.maxEntries,
		dailyCreationCap: options?.dailyCreationCap,
		now: options?.now,
	});
	storesToClose.push(store);
	const handler = createShareHandler({
		store,
		allowedOrigins: options?.allowedOrigins,
		rateLimitPerMinute: options?.rateLimitPerMinute,
		rateLimitPerHour: options?.rateLimitPerHour,
		now: options?.now,
	});
	return { store, handler };
}

afterEach(() => {
	while (storesToClose.length > 0) {
		storesToClose.pop()?.close();
	}
});

describe("gram-share service", () => {
	it("creates, deduplicates, and fetches valid share payloads with security headers", async () => {
		const { handler, store } = makeApp();
		const payload = encodeJson({
			c: "Mix @flour{500g} and @water{350g}.",
			out: "runSheet",
			opt: { bakersMathOnly: true },
		});

		const post1 = await handler(
			new Request("https://gram-lang.org/api/share", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					"x-real-ip": "203.0.113.1",
				},
				body: JSON.stringify({ payload }),
			}),
		);
		expect(post1.status).toBe(201);
		const body1 = (await post1.json()) as { id: string };
		expect(body1.id).toMatch(/^[A-Za-z0-9_-]{10}$/);
		expect(store.count()).toBe(1);

		// Identical payload deduplicates to the exact same ID.
		const post2 = await handler(
			new Request("https://gram-lang.org/api/share", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					"x-real-ip": "203.0.113.2",
				},
				body: JSON.stringify({ payload }),
			}),
		);
		expect(post2.status).toBe(200);
		const body2 = (await post2.json()) as { id: string };
		expect(body2.id).toBe(body1.id);
		expect(store.count()).toBe(1);

		// Fetch returns the payload with strict security and immutable cache headers.
		const get = await handler(
			new Request(`https://gram-lang.org/api/share/${body1.id}`),
		);
		expect(get.status).toBe(200);
		expect(get.headers.get("x-content-type-options")).toBe("nosniff");
		expect(get.headers.get("content-security-policy")).toBe(
			"default-src 'none'",
		);
		expect(get.headers.get("cache-control")).toContain("immutable");

		const fetched = (await get.json()) as { payload: string };
		const decoded = JSON.parse(
			inflateRawSync(fromBase64Url(fetched.payload)!).toString("utf-8"),
		);
		expect(decoded).toEqual({
			c: "Mix @flour{500g} and @water{350g}.",
			out: "runSheet",
			opt: { bakersMathOnly: true },
		});
	});

	it("rejects invalid schemas, unknown keys, prototype pollution, and zip bombs", async () => {
		const { handler } = makeApp();
		const postPayload = (payload: string) =>
			handler(
				new Request("https://gram-lang.org/api/share", {
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-real-ip": "203.0.113.10",
					},
					body: JSON.stringify({ payload }),
				}),
			);

		// Corrupted base64 / deflate
		expect((await postPayload("not!valid!")).status).toBe(400);
		expect((await postPayload("AAAA")).status).toBe(400);

		// Unknown top-level key
		expect(
			(await postPayload(encodeJson({ c: "ok", evil: "script" }))).status,
		).toBe(400);

		// Empty object (neither c nor fs)
		expect((await postPayload(encodeJson({}))).status).toBe(400);

		// Both c and fs
		expect(
			(await postPayload(encodeJson({ c: "a", fs: { "/a.gram": "a" } })))
				.status,
		).toBe(400);

		// Prototype pollution key
		const protoJson = '{"c":"ok","opt":{"__proto__":true}}';
		const protoEncoded = toBase64Url(
			deflateRawSync(Buffer.from(protoJson, "utf-8")),
		);
		expect((await postPayload(protoEncoded)).status).toBe(400);

		// Zip bomb: highly compressible 250 KB JSON (> 128 KB decompressed cap)
		const bomb = encodeJson({ c: "a".repeat(250_000) });
		expect(bomb.length).toBeLessThan(2000);
		expect((await postPayload(bomb)).status).toBe(413);
	});

	it("enforces allowed origins when configured", async () => {
		const { handler } = makeApp({
			allowedOrigins: ["https://gram-lang.org"],
		});
		const payload = encodeJson({ c: "Boil @water{500ml}." });

		const missingOrigin = await handler(
			new Request("https://gram-lang.org/api/share", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ payload }),
			}),
		);
		expect(missingOrigin.status).toBe(403);

		const badOrigin = await handler(
			new Request("https://gram-lang.org/api/share", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "https://evil.example",
				},
				body: JSON.stringify({ payload }),
			}),
		);
		expect(badOrigin.status).toBe(403);

		const goodOrigin = await handler(
			new Request("https://gram-lang.org/api/share", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "https://gram-lang.org",
				},
				body: JSON.stringify({ payload }),
			}),
		);
		expect(goodOrigin.status).toBe(201);
	});

	it("rate-limits per IP and enforces daily creation cap", async () => {
		let nowSec = 1_700_000_000;
		const { handler } = makeApp({
			rateLimitPerMinute: 2,
			rateLimitPerHour: 10,
			dailyCreationCap: 3,
			now: () => nowSec,
		});

		const create = (ip: string, n: number) =>
			handler(
				new Request("https://gram-lang.org/api/share", {
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-real-ip": ip,
					},
					body: JSON.stringify({ payload: encodeJson({ c: `Step ${n}` }) }),
				}),
			);

		expect((await create("198.51.100.1", 1)).status).toBe(201);
		expect((await create("198.51.100.1", 2)).status).toBe(201);
		const limited = await create("198.51.100.1", 3);
		expect(limited.status).toBe(429);
		expect(limited.headers.get("retry-after")).toBeTruthy();

		// Another IP can still create 1 more, then hits the global daily cap (3).
		expect((await create("198.51.100.2", 3)).status).toBe(201);
		expect((await create("198.51.100.2", 4)).status).toBe(429);

		// Next minute + next day resets both limits.
		nowSec += 86_500;
		expect((await create("198.51.100.1", 5)).status).toBe(201);
	});

	it("evicts least-recently-accessed entries when maxEntries is exceeded", async () => {
		let nowSec = 1_700_000_000;
		const { handler, store } = makeApp({
			maxEntries: 2,
			now: () => nowSec,
		});

		const put = async (text: string) => {
			const res = await handler(
				new Request("https://gram-lang.org/api/share", {
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-real-ip": "198.51.100.9",
					},
					body: JSON.stringify({ payload: encodeJson({ c: text }) }),
				}),
			);
			return ((await res.json()) as { id: string }).id;
		};

		const id1 = await put("Recipe 1");
		nowSec += 10;
		const id2 = await put("Recipe 2");

		// Two days later, read id1 so its last_accessed_at becomes newer than id2.
		nowSec += 2 * 86_400;
		expect(
			(await handler(new Request(`https://gram-lang.org/api/share/${id1}`)))
				.status,
		).toBe(200);

		// Inserting id3 should evict id2 (oldest last_accessed_at), keeping id1 and id3.
		nowSec += 10;
		const id3 = await put("Recipe 3");
		expect(store.count()).toBe(2);
		expect(
			(await handler(new Request(`https://gram-lang.org/api/share/${id1}`)))
				.status,
		).toBe(200);
		expect(
			(await handler(new Request(`https://gram-lang.org/api/share/${id2}`)))
				.status,
		).toBe(404);
		expect(
			(await handler(new Request(`https://gram-lang.org/api/share/${id3}`)))
				.status,
		).toBe(200);
	});

	it("exposes health endpoint and validates share ID format on GET", async () => {
		const { handler } = makeApp();
		const health = await handler(
			new Request("https://gram-lang.org/api/share/health"),
		);
		expect(health.status).toBe(200);
		expect(await health.json()).toEqual({ ok: true });

		const badId = await handler(
			new Request("https://gram-lang.org/api/share/bad!id"),
		);
		expect(badId.status).toBe(400);

		const traversal = await handler(
			new Request("https://gram-lang.org/api/share/../../etc/passwd"),
		);
		expect(traversal.status).toBe(404);

		const missing = await handler(
			new Request("https://gram-lang.org/api/share/abcdefghij"),
		);
		expect(missing.status).toBe(404);
	});
});
