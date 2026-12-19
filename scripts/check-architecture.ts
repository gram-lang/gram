#!/usr/bin/env bun
// Package boundaries of the Gram pipeline, checked on every `bun run ci`.
//
//   bun run architecture:check   silent when clean, exit 1 with one line per breach
//
// Each rule reads the imports of a package's sources (`src/`, tests left
// out) and the dependencies of its package.json. A breach prints the file,
// the import and the reason, so that it can be fixed in one pass. See
// "Architecture" in .agents/AGENTS.md before changing a rule.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");

interface Rule {
	/** Directory whose sources are read, from the repository root. */
	dir: string;
	/** Only the sources whose path (from the repository root) matches. Default: every source of `dir`. */
	only?: RegExp;
	/** package.json whose dependencies are read, when the rule covers them. */
	manifest?: string;
	/** Why the boundary exists, printed with each breach. */
	reason: string;
	/** Whether an import (a bare specifier, or a relative one resolved from the repository root) is allowed. */
	allows(specifier: string, resolved: string | null): boolean;
}

/** `@scope/name/sub` → `@scope/name`, `name/sub` → `name`. */
export function packageName(specifier: string): string {
	const parts = specifier.split("/");
	return specifier.startsWith("@")
		? parts.slice(0, 2).join("/")
		: (parts[0] ?? specifier);
}

const isBuiltin = (s: string) => s.startsWith("node:") || s.startsWith("bun:");

export const RULES: readonly Rule[] = [
	{
		dir: "packages/scheduler/src",
		manifest: "packages/scheduler/package.json",
		reason:
			"the scheduler sits below kitchen and imports no @gram-lang/* package (i18n included), nor anything outside its own src/",
		allows: (s, resolved) =>
			resolved !== null
				? resolved.startsWith("packages/scheduler/src/")
				: !s.startsWith("@gram-lang/"),
	},
	...(["kitchen", "analyzer"] as const).map(
		(name): Rule => ({
			dir: `packages/${name}/src`,
			manifest: `packages/${name}/package.json`,
			reason: `${name} sits below modules and never depends on @gram-lang/modules`,
			allows: (s, resolved) =>
				resolved !== null
					? !resolved.startsWith("packages/modules/")
					: packageName(s) !== "@gram-lang/modules",
		}),
	),
	...(["scheduler", "kitchen", "analyzer", "modules"] as const).map(
		(name): Rule => ({
			dir: `packages/${name}/src/format2`,
			only: /\/types\.ts$/,
			reason:
				"the format 2 types are a contract of their own (format 2 RFC, 2.1): they import only from their own format2/ folder or another @gram-lang/*/format2, never format 1's internal types",
			allows: (s, resolved) =>
				resolved !== null
					? resolved.startsWith(`packages/${name}/src/format2/`)
					: /^@gram-lang\/[a-z-]+\/format2$/.test(s),
		}),
	),
	{
		dir: "packages/parser/src",
		manifest: "packages/parser/package.json",
		reason:
			"the parser stays framework-free and runs in the browser: ohm-js is its only dependency, no node: module (discuss before adding one)",
		allows: (s, resolved) =>
			resolved !== null
				? resolved.startsWith("packages/parser/")
				: packageName(s) === "ohm-js",
	},
	{
		dir: "packages/docs/src/components/playground",
		reason:
			"the playground keeps a short list of dependencies, guarded by its bundle size (discuss before adding one, then add it to PLAYGROUND_PACKAGES)",
		allows: (s, resolved) =>
			resolved !== null ||
			isBuiltin(s) ||
			s.startsWith("@gram-lang/") ||
			PLAYGROUND_PACKAGES.has(packageName(s)),
	},
];

/** What the playground may import besides `@gram-lang/*`. */
const PLAYGROUND_PACKAGES = new Set([
	"vue",
	"@codemirror/commands",
	"@codemirror/lint",
	"@codemirror/state",
	"@codemirror/view",
	"shiki",
	"yaml",
]);

const SOURCE = /\.(ts|tsx|mts|js|mjs|vue)$/;
const TEST = /\.test\.|\/tests?\//;
// `import x from "s"`, `export … from "s"`, `import "s"`, `import("s")`,
// `require("s")`; a specifier has no space (`field: "from" | "to"` is no import).
const IMPORT =
	/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"'\s]+)["']/g;

function sources(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		if (statSync(path).isDirectory())
			return entry === "node_modules" ? [] : sources(path);
		return SOURCE.test(entry) && !TEST.test(path) ? [path] : [];
	});
}

/** The imports of a source, with comments left out (a `// from "x"` in prose is not one). */
export function importsOf(text: string): string[] {
	const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
	return [...code.matchAll(IMPORT)].map((m) => m[1] as string);
}

export function checkArchitecture(root = ROOT): string[] {
	const breaches: string[] = [];
	for (const rule of RULES) {
		for (const file of sources(join(root, rule.dir))) {
			const where = relative(root, file);
			if (rule.only && !rule.only.test(where)) continue;
			for (const specifier of importsOf(readFileSync(file, "utf8"))) {
				const resolved = specifier.startsWith(".")
					? relative(root, resolve(dirname(file), specifier))
					: null;
				if (!rule.allows(specifier, resolved))
					breaches.push(`${where}: imports "${specifier}": ${rule.reason}.`);
			}
		}
		if (!rule.manifest) continue;
		const manifest = JSON.parse(
			readFileSync(join(root, rule.manifest), "utf8"),
		) as Record<string, Record<string, string> | undefined>;
		for (const field of [
			"dependencies",
			"peerDependencies",
			"optionalDependencies",
		]) {
			for (const name of Object.keys(manifest[field] ?? {})) {
				if (!rule.allows(name, null))
					breaches.push(
						`${rule.manifest}: ${field} lists "${name}": ${rule.reason}.`,
					);
			}
		}
	}
	return breaches;
}

if (import.meta.main) {
	const breaches = checkArchitecture();
	if (breaches.length > 0) {
		console.error(
			`Architecture: ${breaches.length} breach(es) of the package boundaries\n`,
		);
		for (const b of breaches) console.error(`  ${b}`);
		process.exit(1);
	}
}
