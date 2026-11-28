import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ModuleHost } from "@gram-lang/modules";
import { resolveProjectPath } from "@gram-lang/modules/node";

/**
 * The narrow slice of `vscode-languageserver`'s `TextDocuments` this host
 * actually needs — `documents` in `server.ts` satisfies this structurally,
 * with no adapter required. Kept this narrow so tests can hand it a plain
 * `Map`-backed fake instead of constructing a real `TextDocuments`.
 */
export interface OpenDocumentSource {
	get(uri: string): { getText(): string } | undefined;
}

/**
 * The language server's `ModuleHost` (module-imports RFC §B.2): the same
 * resolve() arithmetic as `createCliModuleHost` (`resolveProjectPath`, from
 * `@gram-lang/modules/node`), but every uri is a `file:` URL
 * — matching what `TextDocuments`/`DocumentState` already use everywhere
 * else in this server — instead of the CLI host's bare filesystem paths.
 * `read()` checks the live open-editor buffer before falling back to disk,
 * so an *unsaved* edit in a dependency is visible to whoever imports it —
 * the same thing `getFreshState` already guarantees for the document being
 * edited itself.
 */
export function createLspModuleHost(
	projectRoot: string,
	openDocs: OpenDocumentSource,
	paths?: Record<string, string>,
): ModuleHost {
	return {
		resolve(specifier: string, fromUri: string): string {
			return pathToFileURL(
				resolveProjectPath(
					specifier,
					fileURLToPath(fromUri),
					projectRoot,
					paths,
				),
			).toString();
		},
		read(uri: string): string {
			const open = openDocs.get(uri);
			if (open) return open.getText();
			return readFileSync(fileURLToPath(uri), "utf-8");
		},
	};
}
