import { describe, expect, it } from "bun:test";
import { posix, win32 } from "node:path";
import { resolveProjectDir, resolveProjectPath } from "../src/node";

// The path arithmetic of every filesystem ModuleHost (CLI, language server),
// tested once here for both systems: `path.posix` and `path.win32` stand in
// for the running one, so Windows semantics are checked on Linux too. Each
// host keeps only a test of its wiring.

describe("resolveProjectPath (POSIX)", () => {
	const root = "/project";
	const entry = "/project/recipe.gram";
	const resolve = (
		specifier: string,
		from = entry,
		paths?: Record<string, string>,
	) => resolveProjectPath(specifier, from, root, paths, posix);

	it("resolves a relative specifier against the importer's directory", () => {
		expect(resolve("./bases/pate.gram")).toBe("/project/bases/pate.gram");
		expect(resolve("../pate.gram", "/project/deep/r.gram")).toBe(
			"/project/pate.gram",
		);
	});

	it("resolves '@/' against the project root, from any depth", () => {
		expect(resolve("@/bases/pate.gram", "/project/deep/nested/r.gram")).toBe(
			"/project/bases/pate.gram",
		);
	});

	it("resolves '@alias/' against its declared paths: entry", () => {
		expect(
			resolve("@bases/pate.gram", entry, { bases: "./shared/bases" }),
		).toBe("/project/shared/bases/pate.gram");
	});

	it("throws on an undeclared alias, with or without a paths: map", () => {
		expect(() =>
			resolve("@sauces/tomate.gram", entry, { bases: "./shared/bases" }),
		).toThrow(/"@sauces\/" is not declared/);
		expect(() => resolve("@bases/pate.gram")).toThrow(/is not declared/);
	});

	it.each([
		"toString",
		"constructor",
		"hasOwnProperty",
		"__proto__",
	])("throws on an alias named like an Object.prototype key (%s)", (alias) => {
		expect(() => resolve(`@${alias}/x.gram`)).toThrow(
			`"@${alias}/" is not declared`,
		);
		expect(() =>
			resolve(`@${alias}/x.gram`, entry, { bases: "./shared/bases" }),
		).toThrow(`"@${alias}/" is not declared`);
	});

	it.each([
		["../outside.gram"],
		["./sub/../../outside.gram"],
		["./a/../../outside.gram"],
		["@/../outside.gram"],
		// A sibling folder whose name merely starts like the root.
		["../project-other/a.gram"],
	])("refuses %p, which escapes the project", (specifier) => {
		expect(() => resolve(specifier)).toThrow(/outside the project root/);
	});

	it("confines an alias whose paths: entry points outside the project", () => {
		expect(() =>
			resolve("@evil/passwd.gram", entry, { evil: "../../etc" }),
		).toThrow(/outside the project root/);
	});

	it("accepts a folder whose name starts with '..'", () => {
		expect(resolve("./..notes/a.gram")).toBe("/project/..notes/a.gram");
		expect(resolve("@/..notes/a.gram", "/project/deep/r.gram")).toBe(
			"/project/..notes/a.gram",
		);
	});
});

describe("resolveProjectPath (Windows)", () => {
	const root = "C:\\proj";
	const entry = "C:\\proj\\recipe.gram";
	const resolve = (
		specifier: string,
		from = entry,
		paths?: Record<string, string>,
	) => resolveProjectPath(specifier, from, root, paths, win32);

	it("resolves forward-slash specifiers to Windows paths", () => {
		expect(resolve("./bases/pate.gram")).toBe("C:\\proj\\bases\\pate.gram");
		expect(resolve("@/bases/pate.gram", "C:\\proj\\deep\\r.gram")).toBe(
			"C:\\proj\\bases\\pate.gram",
		);
		expect(
			resolve("@bases/pate.gram", entry, { bases: "./shared/bases" }),
		).toBe("C:\\proj\\shared\\bases\\pate.gram");
	});

	it("refuses a path that escapes the project", () => {
		expect(() => resolve("../outside.gram")).toThrow(/outside the project/);
		expect(() => resolve("../proj-other/a.gram")).toThrow(
			/outside the project/,
		);
	});

	it("refuses a target on another drive, which relative() returns absolute", () => {
		expect(() =>
			resolve("@evil/a.gram", entry, { evil: "D:\\elsewhere" }),
		).toThrow(/outside the project/);
	});

	it("ignores the case of the drive letter, as Windows does", () => {
		expect(resolve("./a.gram", "c:\\proj\\recipe.gram")).toBe(
			"c:\\proj\\a.gram",
		);
	});

	it("accepts a folder whose name starts with '..'", () => {
		expect(resolve("./..notes/a.gram")).toBe("C:\\proj\\..notes\\a.gram");
	});
});

describe("@gram-lang/modules/node stays a separate entry", () => {
	it("is the only source file importing a node: module", async () => {
		const { readdirSync, readFileSync } = await import("node:fs");
		const { join } = await import("node:path");
		const src = join(import.meta.dir, "../src");
		const files = readdirSync(src, { recursive: true, encoding: "utf8" })
			.filter((f) => f.endsWith(".ts"))
			.filter((f) =>
				/from\s+["']node:/.test(readFileSync(join(src, f), "utf8")),
			);
		// The main entry (and ./lint) must load in the browser playground.
		expect(files).toEqual(["node.ts"]);
	});
});

// The folder a partial specifier names, for path completion: the same
// arithmetic and confinement, so the editor never lists a folder an import
// could not reach.
describe("resolveProjectDir", () => {
	const root = "/project";
	const entry = "/project/deep/recipe.gram";
	const dir = (partial: string, paths?: Record<string, string>) =>
		resolveProjectDir(partial, entry, root, paths, posix);

	it("resolves relative, root and alias folders", () => {
		expect(dir("./")).toBe("/project/deep");
		expect(dir("../")).toBe("/project");
		expect(dir("./sub/")).toBe("/project/deep/sub");
		expect(dir("@/")).toBe("/project");
		expect(dir("@/bases/")).toBe("/project/bases");
		expect(dir("@b/", { b: "./bases" })).toBe("/project/bases");
	});

	it("refuses a folder outside the project", () => {
		expect(() => dir("../../")).toThrow("outside the project root");
		expect(() => dir("../../../")).toThrow("outside the project root");
		expect(() => dir("@/../")).toThrow("outside the project root");
		expect(() => dir("@out/", { out: "../elsewhere" })).toThrow(
			"outside the project root",
		);
	});

	it("refuses an undeclared alias, a backslash, a null byte or another start", () => {
		expect(() => dir("@nope/")).toThrow('"@nope/" is not declared');
		expect(() => dir(".\\sub\\")).toThrow("backslash");
		expect(() => dir("./a\0/")).toThrow("null byte");
		expect(() => dir("sub/")).toThrow("neither relative");
	});

	it("follows Windows semantics with path.win32", () => {
		expect(
			resolveProjectDir(
				"../",
				"C:\\project\\deep\\r.gram",
				"C:\\project",
				undefined,
				win32,
			),
		).toBe("C:\\project");
		expect(() =>
			resolveProjectDir(
				"../../",
				"C:\\project\\deep\\r.gram",
				"C:\\project",
				undefined,
				win32,
			),
		).toThrow("outside the project root");
	});
});
