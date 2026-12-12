# gram-share

Minimal, zero-dependency Bun + SQLite store for short Gram Playground share links (`/play#s=<id>`).

## Endpoints

- `POST /api/share` - accepts `{ "payload": "<base64url(deflate-raw(SharePayloadV1 JSON))>" }`, validates schema and size limits, deduplicates via SHA-256, and returns `{ "id": "<10-char-id>" }`.
- `GET /api/share/:id` - returns `{ "payload": "<base64url>" }` with immutable caching and `Content-Security-Policy: default-src 'none'`.
- `GET /api/share/health` - liveness probe returning `{ "ok": true }`.

## Environment variables

- `PORT` (default `3000`)
- `DB_PATH` (default `/data/shares.sqlite`)
- `ALLOWED_ORIGINS` (comma-separated origins, e.g. `https://gram-lang.org`; leave unset in local development)
- `MAX_ENTRIES` (default `50000`, LRU eviction when exceeded)
- `DAILY_CAP` (default `2000`, global creations per 24h)
- `RATE_LIMIT_PER_MINUTE` (default `10`, per IP)
- `RATE_LIMIT_PER_HOUR` (default `60`, per IP)
