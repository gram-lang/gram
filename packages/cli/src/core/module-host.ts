import { readFile } from "node:fs/promises";
import type { ModuleHost } from "@gram-lang/modules";
import { resolveProjectPath } from "@gram-lang/modules/node";

/**
 * The CLI's `ModuleHost` implementation (module-imports RFC §B.2): resolves
 * `@use "./x.gram"` specifiers against the importing file's own directory,
 * confined to `projectRoot`, with `resolveProjectPath`
 * (`@gram-lang/modules/node`), the arithmetic the language server's host
 * shares. `resolve` stays pure path arithmetic — no filesystem access — so a
 * confinement violation throws synchronously and `loadModuleGraph` turns it
 * into a `MODULE_SPECIFIER_INVALID` diagnostic rather than a crash.
 *
 * `paths` is the project's `.gram/config.yaml` `paths:` map (alias name →
 * directory, relative to `projectRoot`) — `@use "@bases/pate.gram"` with
 * `paths: { bases: "./shared/bases" }` resolves to
 * `<projectRoot>/shared/bases/pate.gram`. The bare `@/...` form (no alias
 * name) always means `projectRoot` itself and needs no entry in `paths`.
 *
 * `read` defaults to reading `uri` straight off the working-tree filesystem
 * — pass an override (e.g. `gram diff`'s git-ref reader, `services/differ.ts`)
 * to resolve the same path arithmetic against a different source of truth
 * without duplicating it.
 */
export function createCliModuleHost(
	projectRoot: string,
	paths?: Record<string, string>,
	read: (uri: string) => Promise<string> = (uri) => readFile(uri, "utf-8"),
): ModuleHost {
	return {
		resolve: (specifier, fromUri) =>
			resolveProjectPath(specifier, fromUri, projectRoot, paths),
		read,
	};
}
