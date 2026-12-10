import { IpRateLimiter } from "./rateLimit";
import { SHARE_ID_RE, type ShareStore } from "./store";
import {
	MAX_COMPRESSED_CHARS,
	toBase64Url,
	validateEncodedPayload,
} from "./validate";

export interface ShareAppConfig {
	store: ShareStore;
	allowedOrigins?: readonly string[];
	rateLimitPerMinute?: number;
	rateLimitPerHour?: number;
	now?: () => number;
}

const SECURITY_HEADERS: Record<string, string> = {
	"Content-Type": "application/json; charset=utf-8",
	"X-Content-Type-Options": "nosniff",
	"Content-Security-Policy": "default-src 'none'",
	"Referrer-Policy": "no-referrer",
};

const MAX_REQUEST_BODY_BYTES = MAX_COMPRESSED_CHARS + 1024;

function jsonResponse(
	body: unknown,
	status: number,
	extraHeaders: Record<string, string> = {},
): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { ...SECURITY_HEADERS, ...extraHeaders },
	});
}

function clientIpFromRequest(req: Request): string {
	// Caddy injects X-Real-IP from {remote_host}; never trust arbitrary XFF
	// chains unless X-Real-IP is absent (e.g. direct local testing).
	const realIp = req.headers.get("x-real-ip")?.trim();
	if (realIp) return realIp;
	const forwarded = req.headers.get("x-forwarded-for");
	if (forwarded) {
		const parts = forwarded
			.split(",")
			.map((p) => p.trim())
			.filter(Boolean);
		const last = parts[parts.length - 1];
		if (last) return last;
	}
	return "unknown";
}

export function createShareHandler(
	config: ShareAppConfig,
): (req: Request) => Promise<Response> {
	const allowedOrigins = config.allowedOrigins?.length
		? new Set(config.allowedOrigins)
		: null;
	const limiter = new IpRateLimiter({
		perMinute: config.rateLimitPerMinute ?? 10,
		perHour: config.rateLimitPerHour ?? 60,
		now: config.now,
	});

	return async (req: Request): Promise<Response> => {
		const url = new URL(req.url);
		const pathname = url.pathname.replace(/\/+$/, "");

		// Healthcheck endpoint
		if (req.method === "GET" && pathname === "/api/share/health") {
			return jsonResponse({ ok: true }, 200, { "Cache-Control": "no-store" });
		}

		// GET /api/share/:id
		if (req.method === "GET" && pathname.startsWith("/api/share/")) {
			const id = pathname.slice("/api/share/".length);
			if (!SHARE_ID_RE.test(id)) {
				return jsonResponse({ error: "Invalid share ID." }, 400, {
					"Cache-Control": "no-store",
				});
			}
			const compressed = config.store.get(id);
			if (!compressed) {
				return jsonResponse({ error: "Share not found." }, 404, {
					"Cache-Control": "no-store",
				});
			}
			return jsonResponse({ payload: toBase64Url(compressed) }, 200, {
				"Cache-Control": "public, max-age=31536000, immutable",
			});
		}

		// POST /api/share
		if (req.method === "POST" && pathname === "/api/share") {
			if (allowedOrigins) {
				const origin = req.headers.get("origin");
				if (!origin || !allowedOrigins.has(origin)) {
					return jsonResponse({ error: "Origin not allowed." }, 403, {
						"Cache-Control": "no-store",
					});
				}
			}

			const contentType = req.headers.get("content-type") ?? "";
			if (!contentType.toLowerCase().includes("application/json")) {
				return jsonResponse({ error: "Expected application/json body." }, 415, {
					"Cache-Control": "no-store",
				});
			}

			const contentLength = Number(req.headers.get("content-length") ?? "0");
			if (
				Number.isFinite(contentLength) &&
				contentLength > MAX_REQUEST_BODY_BYTES
			) {
				return jsonResponse({ error: "Request body too large." }, 413, {
					"Cache-Control": "no-store",
				});
			}

			const ip = clientIpFromRequest(req);
			const limit = limiter.check(ip);
			if (!limit.allowed) {
				return jsonResponse(
					{ error: "Too many share requests. Try again shortly." },
					429,
					{
						"Cache-Control": "no-store",
						"Retry-After": String(limit.retryAfterSec),
					},
				);
			}

			let rawBody: string;
			try {
				rawBody = await req.text();
			} catch {
				return jsonResponse({ error: "Unable to read request body." }, 400, {
					"Cache-Control": "no-store",
				});
			}
			if (Buffer.byteLength(rawBody, "utf-8") > MAX_REQUEST_BODY_BYTES) {
				return jsonResponse({ error: "Request body too large." }, 413, {
					"Cache-Control": "no-store",
				});
			}

			let parsedBody: unknown;
			try {
				parsedBody = JSON.parse(rawBody);
			} catch {
				return jsonResponse({ error: "Body is not valid JSON." }, 400, {
					"Cache-Control": "no-store",
				});
			}

			const payload =
				typeof parsedBody === "object" &&
				parsedBody !== null &&
				!Array.isArray(parsedBody)
					? (parsedBody as Record<string, unknown>).payload
					: undefined;

			const validation = validateEncodedPayload(payload);
			if (!validation.ok) {
				return jsonResponse({ error: validation.error }, validation.status, {
					"Cache-Control": "no-store",
				});
			}

			const stored = config.store.put(
				validation.canonicalJson,
				validation.compressed,
			);
			if (!stored.ok) {
				return jsonResponse(
					{ error: "Daily share capacity reached. Try again later." },
					429,
					{ "Cache-Control": "no-store", "Retry-After": "3600" },
				);
			}

			return jsonResponse({ id: stored.id }, stored.created ? 201 : 200, {
				"Cache-Control": "no-store",
			});
		}

		return jsonResponse({ error: "Not found." }, 404, {
			"Cache-Control": "no-store",
		});
	};
}
