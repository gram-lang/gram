/// <reference types="node" />
// Node types for this entry only: the main entry stays free of Node built-ins.
import { existsSync } from "node:fs";
import nodePath from "node:path";

/** `node:path`, or one of its flavors (`path.posix`, `path.win32`). */
export type PlatformPath = typeof nodePath;

// Matches `@/rest.gram` (bare root, alias = "") and `@alias/rest.gram`: the
// two `@`-prefixed forms `validateSpecifier` accepts (module-imports RFC
// §B.1). Anything after the slash, more slashes included, is the path under
// that base.
const AT_SPECIFIER_RE = /^@([^/]*)\/(.+)$/;

/**
 * `resolved` itself when it lies inside `projectRoot` (or is the root), else
 * throws. `..` alone or `../…` escapes the root; a folder whose name only
 * starts with `..` (`..notes`) does not. A path on another drive (Windows)
 * comes back from `relative()` absolute, and escapes too.
 */
function confine(
	path: PlatformPath,
	resolved: string,
	projectRoot: string,
	specifier: string,
): string {
	const rel = path.relative(projectRoot, resolved);
	if (rel === "") return resolved;
	if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
		throw new Error(
			`"${specifier}" resolves outside the project root (${projectRoot}).`,
		);
	}
	return resolved;
}

/**
 * Where a `@use` specifier points on disk, confined to the project folder
 * (module-imports RFC §B.2): the arithmetic every filesystem `ModuleHost`
 * shares (the CLI's, the language server's), so a fix to it is made, and
 * tested, once.
 *
 * - `./x.gram`, `../x.gram`: against the importing file's directory
 *   (`fromPath`, a filesystem path, not a `file:` URL).
 * - `@/x.gram`: against `projectRoot`.
 * - `@alias/x.gram`: against `paths[alias]`, a directory relative to
 *   `projectRoot` (the `paths:` map of `.gram/config.yaml`).
 *
 * Pure path arithmetic, no disk access: it throws on an undeclared alias or a
 * path outside the project, which `loadModuleGraph` turns into a
 * `MODULE_SPECIFIER_INVALID` diagnostic. It does not check the specifier's
 * shape: `validateSpecifier` (main entry) does, before any host is called.
 *
 * `path` defaults to `node:path` for the running system; pass `path.win32`
 * or `path.posix` to get another system's semantics (tests do).
 */
export function resolveProjectPath(
	specifier: string,
	fromPath: string,
	projectRoot: string,
	paths?: Record<string, string>,
	path: PlatformPath = nodePath,
): string {
	return resolveUnderProject(
		specifier,
		AT_SPECIFIER_RE,
		fromPath,
		projectRoot,
		paths,
		path,
	);
}

// The directory part of a specifier being typed: `@/`, `@alias/` and what
// follows, possibly nothing.
const AT_DIRECTORY_RE = /^@([^/]*)\/(.*)$/;

/**
 * The folder a partial `@use` specifier names (`./`, `../bases/`, `@/`,
 * `@alias/sub/`), with the arithmetic and the confinement of
 * `resolveProjectPath`: what the editor lists when it completes a path, so
 * it never offers a folder an import could not reach. Throws, as
 * `resolveProjectPath` does, on an undeclared alias or a folder outside the
 * project; and on what `validateSpecifier` would refuse once the path is
 * complete: a backslash, a null byte, or a start other than `./`, `../`
 * and `@…/`.
 */
export function resolveProjectDir(
	dirSpecifier: string,
	fromPath: string,
	projectRoot: string,
	paths?: Record<string, string>,
	path: PlatformPath = nodePath,
): string {
	if (dirSpecifier.includes("\\") || dirSpecifier.includes("\0")) {
		throw new Error(
			`"${dirSpecifier}" holds a backslash or a null byte: @use paths take forward slashes only.`,
		);
	}
	if (
		!AT_DIRECTORY_RE.test(dirSpecifier) &&
		!dirSpecifier.startsWith("./") &&
		!dirSpecifier.startsWith("../")
	) {
		throw new Error(
			`"${dirSpecifier}" is neither relative ("./", "../") nor a project path ("@/", "@alias/").`,
		);
	}
	return resolveUnderProject(
		dirSpecifier,
		AT_DIRECTORY_RE,
		fromPath,
		projectRoot,
		paths,
		path,
	);
}

/** The arithmetic `resolveProjectPath` and `resolveProjectDir` share. */
function resolveUnderProject(
	specifier: string,
	atRe: RegExp,
	fromPath: string,
	projectRoot: string,
	paths: Record<string, string> | undefined,
	path: PlatformPath,
): string {
	const atMatch = atRe.exec(specifier);
	if (atMatch) {
		const [, alias, rest = ""] = atMatch;
		if (alias === "") {
			return confine(
				path,
				path.resolve(projectRoot, rest),
				projectRoot,
				specifier,
			);
		}
		const aliasDir =
			paths && Object.hasOwn(paths, alias!) ? paths[alias!] : undefined;
		if (aliasDir === undefined) {
			throw new Error(
				`"@${alias}/" is not declared. Add it to "paths:" in .gram/config.yaml (e.g. paths: { ${alias}: ./some/dir }).`,
			);
		}
		return confine(
			path,
			path.resolve(projectRoot, aliasDir, rest),
			projectRoot,
			specifier,
		);
	}
	return confine(
		path,
		path.resolve(path.dirname(fromPath), specifier),
		projectRoot,
		specifier,
	);
}

/**
 * The project `start` belongs to: the nearest folder, `start` itself
 * included, that holds a `.gram` entry; `null` when no folder up to the
 * filesystem root does. Synchronous: a few `existsSync` calls, cheap enough
 * for the language server's synchronous module resolution, and the one walk
 * the CLI and the language server share.
 */
export function searchProjectRoot(start: string): string | null {
	let dir = nodePath.resolve(start);
	while (true) {
		if (existsSync(nodePath.join(dir, ".gram"))) return dir;
		const parent = nodePath.dirname(dir);
		if (parent === dir) return null;
		dir = parent;
	}
}

/**
 * The project root `@/` imports and `.gram/config.yaml` are read from:
 * `searchProjectRoot(start)`, else `start` itself (resolved), so a recipe
 * outside any project still resolves its relative imports.
 */
export function findProjectRoot(start: string): string {
	return searchProjectRoot(start) ?? nodePath.resolve(start);
}
