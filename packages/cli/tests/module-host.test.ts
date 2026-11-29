import { describe, it, expect } from "bun:test";
import { join } from "node:path";
import { createCliModuleHost } from "../src/core/module-host";

// The path arithmetic itself (relative, `@/`, `@alias/`, confinement, Windows)
// is tested once in packages/modules/tests/node-path.test.ts: this only checks
// that the CLI host hands it its project root and `paths:` map.
describe("createCliModuleHost", () => {
	const root = "/project";
	const entry = join(root, "recipe.gram");

	it("resolves through resolveProjectPath with its root and paths: map", () => {
		const host = createCliModuleHost(root, { bases: "./shared/bases" });
		expect(host.resolve("./bases/pate.gram", entry)).toBe(
			join(root, "bases/pate.gram"),
		);
		expect(host.resolve("@bases/pate.gram", entry)).toBe(
			join(root, "shared/bases/pate.gram"),
		);
	});

	it("throws synchronously on a path outside the project", () => {
		const host = createCliModuleHost(root);
		expect(() => host.resolve("../outside.gram", entry)).toThrow(
			/outside the project root/,
		);
	});

	it("reads through the given reader", async () => {
		const host = createCliModuleHost(
			root,
			undefined,
			async (uri) => `read ${uri}`,
		);
		expect(await host.read(entry)).toBe(`read ${entry}`);
	});
});
