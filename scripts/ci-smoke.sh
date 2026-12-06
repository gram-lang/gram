#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(pwd)"
TMP_BASE="$(mktemp -d /tmp/gram-smoke.XXXXXX)"
SMOKE_PACKS="$TMP_BASE/packs"
SMOKE_INSTALL="$TMP_BASE/install"
SMOKE_ENV="$TMP_BASE/env"
mkdir -p "$SMOKE_PACKS" "$SMOKE_INSTALL" "$SMOKE_ENV"

cleanup() {
	rm -rf "$TMP_BASE"
}
trap cleanup EXIT

# Pack all published packages in parallel outside the workspace so concurrent
# lint/typecheck/git checks never observe temporary tarballs.
PACKAGES=(i18n format parser modules scheduler kitchen analyzer renderer language-server cli)
pids=()
for p in "${PACKAGES[@]}"; do
	(cd "$REPO_DIR/packages/$p" && bun pm pack --destination "$SMOKE_PACKS" >/dev/null) &
	pids+=($!)
done
for pid in "${pids[@]}"; do
	wait "$pid"
done

cd "$SMOKE_INSTALL"
npm init -y >/dev/null
npm install --prefer-offline --no-audit --no-fund "$SMOKE_PACKS"/*.tgz >/dev/null

GRAM_BIN="$SMOKE_INSTALL/node_modules/.bin/gram"

"$GRAM_BIN" check "$REPO_DIR/packages/kitchen/tests/fixtures/valid/simple_recipe.gram" >/dev/null
"$GRAM_BIN" build "$REPO_DIR/packages/kitchen/tests/fixtures/valid/simple_recipe.gram" \
	| node -e 'JSON.parse(require("fs").readFileSync(0, "utf-8"))'
"$GRAM_BIN" --help >/dev/null
! "$GRAM_BIN" build "$REPO_DIR/conformance/cases/err-001-invalid-composite-spacing/input.gram" >/dev/null 2>&1

echo "broken: {physical: {density: not-a-number}}" > "$TMP_BASE/bad-db.yaml"
"$GRAM_BIN" build "$REPO_DIR/packages/kitchen/tests/fixtures/valid/simple_recipe.gram" --db "$TMP_BASE/bad-db.yaml" \
	2>"$TMP_BASE/bad-db-stderr.txt" \
	| node -e 'JSON.parse(require("fs").readFileSync(0, "utf-8"))' >/dev/null
grep -q "Ignoring 1 invalid ingredient" "$TMP_BASE/bad-db-stderr.txt"

# gram lsp: a framed initialize must get a framed answer, first byte included
# (no update notice or usage on stdout). Exits immediately once the response
# header arrives instead of sleeping a fixed duration.
GRAM_BIN="$GRAM_BIN" node -e '
const { spawn } = require("node:child_process");
const frame = (o) => {
	const b = JSON.stringify(o);
	return `Content-Length: ${Buffer.byteLength(b)}\r\n\r\n${b}`;
};
const child = spawn(process.env.GRAM_BIN, ["lsp", "--stdio"], {
	stdio: ["pipe", "pipe", "pipe"],
});
let out = "";
let err = "";
const timer = setTimeout(() => {
	child.kill();
	console.error("LSP smoke test timed out. stderr:", err);
	process.exit(1);
}, 15000);
child.stderr.on("data", (d) => { err += d.toString("utf8"); });
child.stdout.on("data", (d) => {
	out += d.toString("utf8");
	if (out.length >= 16) {
		clearTimeout(timer);
		if (!out.startsWith("Content-Length: ")) {
			console.error("Unexpected LSP stdout prefix:", JSON.stringify(out.slice(0, 80)));
			child.kill();
			process.exit(1);
		}
		child.stdin.write(frame({ jsonrpc: "2.0", id: 2, method: "shutdown" }));
		child.stdin.write(frame({ jsonrpc: "2.0", id: 3, method: "exit" }));
		child.stdin.end();
		child.kill();
		process.exit(0);
	}
});
child.on("exit", (code) => {
	if (out.length < 16) {
		clearTimeout(timer);
		console.error(`LSP exited early (code=${code}). stdout=${JSON.stringify(out)} stderr=${err}`);
		process.exit(1);
	}
});
child.stdin.write(frame({
	jsonrpc: "2.0",
	id: 1,
	method: "initialize",
	params: { processId: null, rootUri: null, capabilities: {} },
}));
'

cd "$SMOKE_ENV"
echo "GEMINI_API_KEY=fake-key-for-smoke-test" > .env
! "$GRAM_BIN" import does-not-exist.gram 2>"$TMP_BASE/env-smoke-stderr.txt"
! grep -q 'No AI provider configured' "$TMP_BASE/env-smoke-stderr.txt"
