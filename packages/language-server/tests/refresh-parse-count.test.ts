import { beforeEach, describe, expect, it, mock } from "bun:test";
import * as parser from "@gram-lang/parser";

// Counts every parse of a whole document, wherever it happens: in
// `loadModuleGraph` (`@gram-lang/modules` imports the parser, it does not
// bundle it) and in `parseDocument`. The real function is captured before the
// mock: `mock.module` rewrites the namespace already imported, so calling
// `parser.getAST` from inside the mock would call the mock itself.
const realGetAST = parser.getAST;
const parsed: string[] = [];
mock.module("@gram-lang/parser", () => ({
	...parser,
	getAST: (source: string) => {
		parsed.push(source);
		return realGetAST(source);
	},
}));

const { createMemoryHost, loadModuleGraph } = await import(
	"@gram-lang/modules"
);
const { DEFAULT_RECIPE_SETTINGS } = await import("@gram-lang/renderer");
const { computeRefresh } = await import("../src/utils/refresh");
const { provideFormatting } = await import("../src/features/formatting");
type CompileSession = import("../src/session").CompileSession;

const SINGLE = {
	"/pate.gram":
		"---\ntitle: Pâte\n---\n\n## Pâte\n\n[Mix] the @flour{500g} and @water{300g}.\n\n[Knead] for ~{10 min}.\n",
};
const MODULES = {
	"/base.gram": "## Base\n\n[Mix] the @flour{200g} and @water{100g}.\n",
	"/creme.gram": "## Crème\n\n[Whip] the @cream{200ml}.\n",
	"/tarte.gram":
		'@use "./base.gram" as &base\n@use "./creme.gram" as &creme\n\n## Montage\n\n[Use] the &base{300g} and &creme{100ml} with @butter{50g}.\n',
};

/** One refresh of `entry`, as `server.ts` runs it, and the parses it made. */
async function refreshOf(
	files: Record<string, string>,
	entry: string,
	session?: CompileSession,
) {
	const cache = new Map();
	parsed.length = 0;
	const result = await computeRefresh(
		files[entry] ?? "",
		1,
		() => loadModuleGraph(entry, createMemoryHost(files)),
		() => true,
		() => ({
			db: {},
			recipe: DEFAULT_RECIPE_SETTINGS,
			...(session && { session }),
			moduleContextOf: (graph) => (graph ? { graph, cache } : undefined),
		}),
	);
	return { result: result!, parsed: [...parsed] };
}

describe("one parse per document per refresh", () => {
	beforeEach(() => {
		parsed.length = 0;
	});

	it("parses a single file once, without a session", async () => {
		const { result, parsed } = await refreshOf(SINGLE, "/pate.gram");
		expect(parsed).toEqual([SINGLE["/pate.gram"]]);
		expect(result.state.ast).toBe(result.graph?.modules.get("/pate.gram")?.ast);
		expect(result.state.compilation).not.toBeNull();
	});

	it("parses a single file once, with a session", async () => {
		for (const session of [
			{ scale: { type: "factor", value: 2 } },
			{ bakersReference: "flour" },
		] satisfies CompileSession[]) {
			const { result, parsed } = await refreshOf(SINGLE, "/pate.gram", session);
			expect(parsed).toEqual([SINGLE["/pate.gram"]]);
			expect(result.viewState?.ast).toBe(result.state.ast);
		}
	});

	it("parses each module of a graph once, with or without a session", async () => {
		for (const session of [
			undefined,
			{ stock: ["/creme.gram"] },
			{ scale: { type: "factor", value: 2 } },
		]) {
			const { result, parsed } = await refreshOf(
				MODULES,
				"/tarte.gram",
				session,
			);
			expect(parsed.toSorted()).toEqual(Object.values(MODULES).toSorted());
			expect(result.state.compilation).not.toBeNull();
		}
	});

	it("parses the text itself when the graph read another one", async () => {
		const files = { ...SINGLE };
		const graph = await loadModuleGraph("/pate.gram", createMemoryHost(files));
		const edited = SINGLE["/pate.gram"].replace("500g", "600g");
		parsed.length = 0;
		const result = await computeRefresh(
			edited,
			2,
			async () => graph,
			() => true,
			() => ({
				db: {},
				recipe: DEFAULT_RECIPE_SETTINGS,
				moduleContextOf: (g) => (g ? { graph: g } : undefined),
			}),
		);
		expect(parsed).toEqual([edited]);
		expect(result!.state.text).toBe(edited);
		expect(result!.state.ast).not.toBe(graph.modules.get("/pate.gram")?.ast);
	});

	it("formats from the state's AST, with no parse of its own", async () => {
		const messy = {
			"/pate.gram":
				"## Pâte\n\n[Mix] the @Flour{ 500.0 g } and @water {300g}.\n",
		};
		const { result } = await refreshOf(messy, "/pate.gram");
		parsed.length = 0;
		const edits = provideFormatting(result.state);
		expect(parsed).toEqual([]);
		expect(edits[0]?.newText).toBe(
			"## Pâte\n\n[Mix] the @Flour{500 g} and @water{300g}.\n",
		);
	});

	it("leaves the graph's entry AST as it was parsed", async () => {
		const graph = await loadModuleGraph(
			"/tarte.gram",
			createMemoryHost(MODULES),
		);
		const before = structuredClone(graph.modules.get("/tarte.gram")?.ast);
		await computeRefresh(
			MODULES["/tarte.gram"],
			1,
			async () => graph,
			() => true,
			() => ({
				db: {},
				recipe: DEFAULT_RECIPE_SETTINGS,
				session: {
					stock: ["/creme.gram"],
					scale: { type: "factor", value: 2 },
				},
				moduleContextOf: (g) =>
					g ? { graph: g, cache: new Map() } : undefined,
			}),
		);
		expect(graph.modules.get("/tarte.gram")?.ast).toEqual(before!);
	});
});
