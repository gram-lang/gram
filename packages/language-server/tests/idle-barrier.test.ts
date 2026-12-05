import { afterEach, describe, expect, it } from "bun:test";
import { Client, URI } from "./helpers/lsp-client";

/*
 * `gram/test/idle`, the barrier of the end-to-end tests: answered once the
 * work of every message sent before it is done, and only by a server started
 * with GRAM_LSP_TEST=1 (which the test client sets unless told otherwise).
 */

const RECIPE = (title: string) =>
	`---\ntitle: ${title}\n---\n\n## Dough\n\nMix @flour{500g} with @water{300g}.\n`;

// Neither parses nor compiles (the one of generic-client.test.ts).
const BROKEN = "## Section\n@ <@parent\n";

const TESTING = { GRAM_LSP_TEST: "1" };

const lastDiagnostics = (client: Client) =>
	client.notes
		.filter(
			(n) =>
				n.method === "textDocument/publishDiagnostics" && n.params.uri === URI,
		)
		.at(-1)?.params.diagnostics as unknown[] | undefined;

const idle = (client: Client) => client.request("gram/test/idle", {});

let client: Client | undefined;
afterEach(() => client?.stop());

describe("gram/test/idle", () => {
	it("is unknown to a server started without GRAM_LSP_TEST", async () => {
		client = new Client({ env: { GRAM_LSP_TEST: undefined } });
		await client.start();
		await expect(idle(client)).rejects.toThrow();
	}, 20_000);

	it("answers after the refresh of an edit still waiting in its debounce", async () => {
		client = new Client({ env: TESTING });
		await client.start({ views: false });
		client.open(RECIPE("Bread"));
		await idle(client);
		expect(lastDiagnostics(client)).toEqual([]);

		client.change(BROKEN, 2);
		await idle(client);
		// No polling: the diagnostics of the new text are already in.
		expect(lastDiagnostics(client)?.length).toBeGreaterThan(0);

		client.change(RECIPE("Loaf"), 3);
		await idle(client);
		expect(lastDiagnostics(client)).toEqual([]);
	}, 20_000);

	it("answers after a settings change, the client's slow answer included", async () => {
		client = new Client({ env: TESTING });
		client.configDelay = 300;
		await client.start({ views: true });
		client.open(RECIPE("Bread"));
		client.openViews(["runSheet"]);
		await idle(client);
		const before = client.views("runSheet").length;
		expect(before).toBeGreaterThan(0);

		client.rests = "longest";
		client.settingChanged();
		await idle(client);
		// The new setting was read, and the open view rendered again with it.
		expect(client.views("runSheet").length).toBeGreaterThan(before);
	}, 20_000);
});
