import { describe, it, expect, afterEach } from "bun:test";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { findProjectRoot, searchProjectRoot } from "../src/node";

// The one project-root walk of the CLI and the language server.
describe("searchProjectRoot / findProjectRoot", () => {
	const dirs: string[] = [];

	afterEach(async () => {
		while (dirs.length > 0)
			await rm(dirs.pop()!, { recursive: true, force: true });
	});

	async function tempDir(): Promise<string> {
		const dir = await mkdtemp(join(tmpdir(), "gram-projroot-"));
		dirs.push(dir);
		return dir;
	}

	it("finds a .gram directory in a parent", async () => {
		const root = await tempDir();
		await mkdir(join(root, ".gram"));
		const nested = join(root, "recipes", "desserts");
		await mkdir(nested, { recursive: true });

		expect(searchProjectRoot(nested)).toBe(root);
		expect(findProjectRoot(nested)).toBe(root);
	});

	it("finds a .gram directory in the start directory itself", async () => {
		const root = await tempDir();
		await mkdir(join(root, ".gram"));

		expect(searchProjectRoot(root)).toBe(root);
		expect(findProjectRoot(root)).toBe(root);
	});

	it("resolves a relative start against the working directory", async () => {
		const root = await tempDir();
		await mkdir(join(root, ".gram"));
		const nested = join(root, "recipes");
		await mkdir(nested);

		expect(findProjectRoot(relative(process.cwd(), nested))).toBe(root);
	});

	it("gives null, or the start directory, when no .gram is found", async () => {
		const dir = await tempDir();
		// A `.gram` above the temp folder would be found: skip rather than lie.
		if (searchProjectRoot(join(dir, "..")) !== null) return;

		expect(searchProjectRoot(dir)).toBeNull();
		expect(findProjectRoot(dir)).toBe(dir);
	});
});
