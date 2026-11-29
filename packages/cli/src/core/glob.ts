import { globSync } from "tinyglobby";
import { statSync } from "node:fs";
import { resolve, extname } from "node:path";
import { GramCLIError, ExitCode } from "../errors";
import { findProjectRoot } from "./workspace";

/** Code-unit order, the same on every machine and locale. */
const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The files `patterns` name, in the order given: a glob's matches sorted by
 * path, every `.gram` file of a folder (`.`, `recipes/`) sorted the same way,
 * a plain path where it stands; a file named twice is kept once, at its
 * first place.
 */
export async function resolveGlob(patterns: string[]): Promise<string[]> {
	const root = await findProjectRoot();
	const files: string[] = [];

	for (const pattern of patterns) {
		if (pattern.includes("*")) {
			files.push(...gramFiles(pattern, root));
		} else if (isDirectory(pattern)) {
			files.push(...gramFiles("**/*.gram", resolve(pattern)));
		} else {
			// A file, or a path that names nothing: reading it reports why.
			files.push(resolve(pattern));
		}
	}

	if (files.length === 0) {
		throw new GramCLIError(
			`No .gram files found for: ${patterns.join(", ")}`,
			ExitCode.Error,
		);
	}

	return [...new Set(files)];
}

/** The `.gram` files `pattern` matches from `cwd`, sorted by path. */
function gramFiles(pattern: string, cwd: string): string[] {
	try {
		// Sorted: the crawl follows the directory's own order, which differs
		// from one filesystem to another, and so would every report listing
		// the files.
		return globSync(pattern, { cwd, absolute: true })
			.filter((f) => extname(f) === ".gram")
			.sort(byPath);
	} catch (err) {
		const code = (err as NodeJS.ErrnoException).code;
		if (code !== "ENOENT" && code !== "EACCES" && code !== "ENOTDIR") throw err;
		// Non-existent or inaccessible directory — treat as no matches
		return [];
	}
}

function isDirectory(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}
