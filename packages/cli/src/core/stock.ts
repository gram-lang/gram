import { join } from "node:path";
import type { ModuleHost } from "@gram-lang/modules";
import type { GramConfig } from "../types";
import { createCliModuleHost } from "./module-host";

// `fromUri`'s dirname is what a bare relative specifier resolves against
// (`ModuleHost.resolve`'s existing fallback, `module-host.ts:65`) — a
// synthetic `__stock__` "file" inside the terminal's own cwd reuses that
// exact resolution logic for a `--stock ./bases/pate.gram` typed (or
// tab-completed) from the shell, with no new resolution path to maintain.
// `@`-prefixed entries ignore `fromUri` entirely (module-host.ts's own
// `AT_SPECIFIER_RE` branch), so the synthetic value is irrelevant there too.
const stockFromUri = (cwd: string) => join(cwd, "__stock__");

/**
 * Resolves a `--stock` flag's comma-split specifiers into the set of module
 * URIs `@gram-lang/modules`'s `composeRecipe` matches against (`depUri`,
 * already-normalized). CLI/argv parsing lives here, not in `@gram-lang/modules`
 * — that package stays free of argv/config-file concerns.
 */
export function resolveStockSet(
	host: ModuleHost,
	specifiers: string[] | undefined,
	cwd = process.cwd(),
): Set<string> {
	const set = new Set<string>();
	if (!specifiers) return set;
	specifiers.forEach((specifier) => {
		const trimmed = specifier.trim();
		if (!trimmed) return;
		set.add(host.resolve(trimmed, stockFromUri(cwd)));
	});
	return set;
}

/**
 * Command-level convenience: splits a citty `--stock` string arg on `,` and
 * resolves it, reusing whatever alias config (`paths:`) the caller already
 * loaded. Every command threading `--stock` calls this instead of
 * hand-rolling the split + host-construction dance. A relative specifier is
 * read from `cwd`, the terminal's working directory by default.
 */
export function resolveStockArg(
	raw: string | undefined,
	projectRoot: string,
	paths: Record<string, string> | undefined,
	cwd = process.cwd(),
): Set<string> | undefined {
	if (!raw) return undefined;
	const host = createCliModuleHost(projectRoot, paths);
	return resolveStockSet(
		host,
		raw
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean),
		cwd,
	);
}

/**
 * Same as `resolveStockArg`, but pulls `projectRoot`/`paths` from a loaded
 * `GramConfig` — the shape every command's `--stock` handling shares.
 */
export function resolveStockFromConfig(
	raw: string | undefined,
	config: Pick<GramConfig, "projectRoot" | "paths">,
	cwd = process.cwd(),
): Set<string> | undefined {
	return resolveStockArg(raw, config.projectRoot ?? cwd, config.paths, cwd);
}

/**
 * Warns on stderr (or through `write`) about `--stock` entries that never
 * matched a `@use` across a batch of results. Never through `log.warn` (which
 * writes to stdout) — commands piping JSON/markdown to stdout rely on stdout
 * carrying nothing else.
 */
export function reportUnusedStock(
	commandLabel: string,
	filesDescription: string,
	stock: Set<string> | undefined,
	results: { usedStock: Set<string> }[],
	write: (text: string) => void = (text) => process.stderr.write(text),
): void {
	if (!stock) return;
	const used = new Set<string>();
	results.forEach((r) => {
		r.usedStock.forEach((u) => {
			used.add(u);
		});
	});
	for (const uri of stock) {
		if (!used.has(uri)) {
			write(
				`${commandLabel}: --stock entry never matched a @use in the files ${filesDescription}: ${uri} (a relative path is resolved from the current directory, not from the recipe)\n`,
			);
		}
	}
}
