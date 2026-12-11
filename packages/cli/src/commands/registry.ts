import type { SubCommandsDef } from "citty";

/**
 * The `gram` commands, each loaded on first use. `index.ts` runs them and
 * `describeCommands()` reads them: a command added here is both callable and
 * described.
 */
export const commands: SubCommandsDef = {
	init: () => import("./init").then((m) => m.default),
	check: () => import("./check").then((m) => m.default),
	build: () => import("./build").then((m) => m.default),
	view: () => import("./view").then((m) => m.default),
	import: () => import("./import").then((m) => m.default),
	db: () => import("./db").then((m) => m.default),
	shop: () => import("./shop").then((m) => m.default),
	watch: () => import("./watch").then((m) => m.default),
	scale: () => import("./scale").then((m) => m.default),
	diff: () => import("./diff").then((m) => m.default),
	cook: () => import("./cook").then((m) => m.default),
	config: () => import("./config").then((m) => m.default),
	format: () => import("./format").then((m) => m.default),
	export: () => import("./export").then((m) => m.default),
	print: () => import("./print").then((m) => m.default),
	plan: () => import("./plan").then((m) => m.default),
	suggest: () => import("./suggest").then((m) => m.default),
	upgrade: () => import("./upgrade").then((m) => m.default),
	lsp: () => import("./lsp").then((m) => m.default),
};

/**
 * Flags read by `index.ts` before citty parses the command line, so any
 * command accepts them (`--verbose` and `--debug` print full stack traces).
 */
export const VERBOSE_FLAGS = ["verbose", "debug"] as const;
