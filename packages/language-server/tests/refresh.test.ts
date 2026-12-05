import { describe, expect, it } from "bun:test";
import { createMemoryHost, loadModuleGraph } from "@gram-lang/modules";
import { DEFAULT_RECIPE_SETTINGS } from "@gram-lang/renderer";
import type { DocumentState } from "../src/document-state";
import { computeRefresh, type RefreshInputs } from "../src/utils/refresh";

const FILES = {
	"/base.gram": "## Base\n\n[Mix] the @flour{200g} and @water{100g}.\n",
	"/tarte.gram":
		'@use "./base.gram" as &base\n\n## Montage\n\n[Use] the &base{300g} with @butter{50g}.\n',
};
const TEXT = FILES["/tarte.gram"];

function inputs(session?: RefreshInputs["session"]): () => RefreshInputs {
	return () => ({
		db: {},
		recipe: DEFAULT_RECIPE_SETTINGS,
		...(session && { session }),
		moduleContextOf: (graph) =>
			graph ? { graph, cache: new Map() } : undefined,
	});
}

/** The quantity of butter on the shopping list of `state`. */
function butterOf(state: DocumentState | undefined): unknown {
	return state?.compilation?.shopping_list.find((i) => i.id === "butter")?.qty;
}

const load = () => loadModuleGraph("/tarte.gram", createMemoryHost(FILES));

describe("computeRefresh", () => {
	it("composes the document against its graph, with no view state without a session", async () => {
		const result = await computeRefresh(TEXT, 3, load, () => true, inputs());
		expect(result).not.toBeNull();
		expect(result!.graph?.entry).toBe("/tarte.gram");
		expect(result!.state.version).toBe(3);
		const ids = result!.state.compilation!.shopping_list.map((i) => i.id);
		expect(ids).toContain("flour");
		expect(result!.viewState).toBeUndefined();
	});

	it("gives the views a compilation of their own under a session", async () => {
		const result = await computeRefresh(
			TEXT,
			3,
			load,
			() => true,
			inputs({ scale: { type: "factor", value: 2 } }),
		);
		expect(butterOf(result!.state)).toBe(50);
		expect(butterOf(result!.viewState)).toBe(100);
	});

	it("drops a result a newer refresh made stale while the graph loaded", async () => {
		const result = await computeRefresh(TEXT, 3, load, () => false, inputs());
		expect(result).toBeNull();
	});

	it("parses without a graph (an untitled buffer)", async () => {
		const result = await computeRefresh(
			"## Pâte\n\n[Mix] the @flour{200g}.\n",
			1,
			async () => undefined,
			() => true,
			inputs(),
		);
		expect(result!.graph).toBeUndefined();
		expect(result!.state.compilation!.shopping_list[0]?.id).toBe("flour");
	});
});
