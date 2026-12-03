import { afterEach, describe, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client, type Note } from "./helpers/lsp-client";

/*
 * The yield measurements the server caches for imported modules, end to end:
 * a measurement must not outlive what it was measured from, be it a module
 * further down the chain or the ingredient database.
 */

interface Update {
	uri: string;
	outputId: string;
	state: "ok" | "paused";
	payload?: unknown;
}

/** The flour bought for the open document, in its latest compiled JSON. */
function flourOf(client: Client, uri: string): number | undefined {
	const update = client.notes
		.filter((n: Note) => n.method === "gram/viewUpdated")
		.map((n) => n.params as unknown as Update)
		.findLast(
			(u) => u.uri === uri && u.outputId === "json" && u.state === "ok",
		);
	const text = (update?.payload as { text?: unknown } | undefined)?.text;
	if (typeof text !== "string") return undefined;
	const compiled = JSON.parse(text) as {
		shopping_list?: { id: string; qty?: unknown }[];
	};
	const qty = compiled.shopping_list?.find((i) => i.id === "flour")?.qty;
	return typeof qty === "number" ? qty : undefined;
}

async function waitForFlour(
	client: Client,
	uri: string,
	expected: number,
	ms = 8000,
): Promise<void> {
	const started = Date.now();
	while (Date.now() - started < ms) {
		const flour = flourOf(client, uri);
		if (flour !== undefined && Math.abs(flour - expected) < 0.01) return;
		await new Promise((r) => setTimeout(r, 25));
	}
	throw new Error(
		`flour never reached ${expected}g in ${ms}ms; last seen: ${flourOf(client, uri)}`,
	);
}

const A = '@use "./b.gram" as &b\n\n## A\n\n[Use] the &b{100g}.\n';

let client: Client | undefined;
let dir: string | undefined;
afterEach(async () => {
	client?.stop();
	if (dir) await rm(dir, { recursive: true, force: true });
	dir = undefined;
});

describe("the cache of module yield measurements", () => {
	it("an edit to C reaches the open A through the closed B", async () => {
		dir = await mkdtemp(join(tmpdir(), "gram-module-cache-"));
		// B uses the whole of C: B's yield follows C's.
		await writeFile(join(dir, "a.gram"), A);
		await writeFile(
			join(dir, "b.gram"),
			'@use "./c.gram" as &c\n\n## B\n\n[Mix] the &c with @sugar{100g}.\n',
		);
		await writeFile(join(dir, "c.gram"), "## C\n\n[Mix] the @flour{100g}.\n");
		const a = pathToFileURL(join(dir, "a.gram")).href;
		const c = pathToFileURL(join(dir, "c.gram")).href;

		client = new Client();
		await client.start({ views: true }, { root: pathToFileURL(dir).href });
		client.open(A, a);
		client.notify("gram/setOpenViews", { uri: a, viewIds: ["json"] });
		// 100g of flour + 100g of sugar, 100g of it used.
		await waitForFlour(client, a, 50);

		// C, edited on disk (B stays closed): 300g of flour + 100g of sugar.
		await writeFile(join(dir, "c.gram"), "## C\n\n[Mix] the @flour{300g}.\n");
		client.notify("workspace/didChangeWatchedFiles", {
			changes: [{ uri: c, type: 2 }],
		});
		await waitForFlour(client, a, 75);
	}, 20_000);

	it("a change to the ingredient database measures the modules again", async () => {
		dir = await mkdtemp(join(tmpdir(), "gram-module-cache-db-"));
		await mkdir(join(dir, ".gram"));
		const db = join(dir, ".gram", "ingredients.yaml");
		const density = (d: number) =>
			`ingredients:\n  flour:\n    name: Flour\n    physical:\n      density: ${d}\n`;
		await writeFile(db, density(0.5));
		await writeFile(join(dir, "a.gram"), A);
		// B's yield in grams hangs on the density of flour: 1 l of it.
		await writeFile(
			join(dir, "b.gram"),
			"## B\n\n[Mix] @flour{1l} with @sugar{500g}.\n",
		);
		const a = pathToFileURL(join(dir, "a.gram")).href;

		client = new Client();
		await client.start({ views: true }, { root: pathToFileURL(dir).href });
		client.open(A, a);
		client.notify("gram/setOpenViews", { uri: a, viewIds: ["json"] });
		// 500g of flour + 500g of sugar: 100g of B is a tenth of it. Also the
		// first measurement, made before the database is read at startup, must
		// not survive its loading.
		await waitForFlour(client, a, 0.1);

		// 1000g of flour + 500g of sugar: 100g of B is a fifteenth of it.
		await writeFile(db, density(1));
		client.notify("workspace/didChangeWatchedFiles", {
			changes: [{ uri: pathToFileURL(db).href, type: 2 }],
		});
		await waitForFlour(client, a, 1 / 15);
	}, 20_000);
});
