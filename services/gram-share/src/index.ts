import { createShareHandler } from "./app";
import {
	DEFAULT_DAILY_CREATION_CAP,
	DEFAULT_MAX_ENTRIES,
	ShareStore,
} from "./store";

function intEnv(name: string, fallback: number): number {
	const raw = process.env[name];
	if (!raw) return fallback;
	const parsed = Number.parseInt(raw, 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const port = intEnv("PORT", 3000);
const hostname = process.env.HOST || "0.0.0.0";
const dbPath = process.env.DB_PATH || "/data/shares.sqlite";
const maxEntries = intEnv("MAX_ENTRIES", DEFAULT_MAX_ENTRIES);
const dailyCreationCap = intEnv("DAILY_CAP", DEFAULT_DAILY_CREATION_CAP);
const rateLimitPerMinute = intEnv("RATE_LIMIT_PER_MINUTE", 10);
const rateLimitPerHour = intEnv("RATE_LIMIT_PER_HOUR", 60);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
	.split(",")
	.map((s) => s.trim())
	.filter(Boolean);

const store = new ShareStore({
	dbPath,
	maxEntries,
	dailyCreationCap,
});

const fetch = createShareHandler({
	store,
	allowedOrigins,
	rateLimitPerMinute,
	rateLimitPerHour,
});

const server = Bun.serve({
	port,
	hostname,
	fetch,
});

console.log(
	`gram-share listening on http://${hostname}:${server.port} (db=${dbPath}, maxEntries=${maxEntries}, origins=${allowedOrigins.length ? allowedOrigins.join(",") : "*"})`,
);

function shutdown() {
	server.stop();
	store.close();
	process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
