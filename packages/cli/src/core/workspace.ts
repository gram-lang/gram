import { searchProjectRoot } from "@gram-lang/modules/node";
import { GramCLIError, ExitCode } from "../errors";

/**
 * The project `start` (default: the working directory) belongs to, else
 * `start` itself: the walk of `@gram-lang/modules/node`, shared with the
 * language server.
 */
export async function findProjectRoot(start = process.cwd()): Promise<string> {
	return searchProjectRoot(start) ?? start;
}

export async function requireProjectRoot(
	start = process.cwd(),
): Promise<string> {
	const root = searchProjectRoot(start);
	if (root === null) {
		throw new GramCLIError(
			"No gram project found in this directory or any parent. Run `gram init` to create one.",
			ExitCode.Error,
		);
	}
	return root;
}
