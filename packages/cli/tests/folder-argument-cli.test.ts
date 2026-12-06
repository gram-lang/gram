import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cliEnv } from "./helpers";

/*
 * `gram check .` is the first command a newcomer types. A folder given where
 * a file or a glob is expected stands for every `.gram` file inside it, in
 * every command that takes one: the run reads the same as the matching glob,
 * where it used to fail on reading the folder (`EISDIR`).
 */

const ENTRY = join(import.meta.dir, "..", "src", "index.ts");

const TART = `---
title: Tarte
---

## Pâte

Mix @flour{200 g} and @butter{100 g}.

Bake for ~{30 min}.
`;

const SOUP = `---
title: Soupe
---

## Bouillon

Simmer @leeks{2} in @water{1 l}.
`;

let project: string;

beforeAll(async () => {
	project = await realpath(await mkdtemp(join(tmpdir(), "gram-cli-folder-")));
	await mkdir(join(project, "recettes", "hiver"), { recursive: true });
	await writeFile(join(project, "recettes", "tarte.gram"), TART, "utf-8");
	await writeFile(join(project, "recettes", "hiver", "soupe.gram"), SOUP);
	await writeFile(join(project, "ingredients.yaml"), "{}\n");
});

afterAll(async () => {
	await rm(project, { recursive: true, force: true });
});

/**
 * Strips ANSI control sequences and transient `@clack/prompts` spinner frames
 * so stdout equality does not depend on how many 80ms ticks elapsed before
 * `spinner.stop()`. Each frame is cleared by `\x1b[1G\x1b[J` (preceded by `\n`
 * under `CI=true` and optionally `\x1b[<n>A` when wrapped).
 */
function stripOutput(raw: Uint8Array): string {
	const text = new TextDecoder().decode(raw);
	let out = "";
	let cursor = 0;
	for (const match of text.matchAll(/\n?(?:\x1b\[(\d+)A)?\x1b\[1G\x1b\[J/g)) {
		out += text.slice(cursor, match.index);
		const linesUp = Number(match[1] ?? 0);
		for (let i = 0; i <= linesUp; i++) {
			const nl = out.lastIndexOf("\n");
			out = nl === -1 ? "" : out.slice(0, nl + (i === linesUp ? 1 : 0));
		}
		cursor = match.index + match[0].length;
	}
	out += text.slice(cursor);
	return out.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");
}

function gram(...args: string[]) {
	const run = Bun.spawnSync([process.execPath, ENTRY, ...args], {
		cwd: project,
		env: cliEnv({ NO_COLOR: "1" }),
	});
	return {
		code: run.exitCode,
		out: stripOutput(run.stdout),
		err: stripOutput(run.stderr),
	};
}

describe("a folder as the file argument", () => {
	it("gram check . reports what gram check alone reports", () => {
		const folder = gram("check", ".", "--skip-db");
		const all = gram("check", "--skip-db");
		expect(folder.err).not.toContain("EISDIR");
		expect(folder.code).toBe(all.code);
		expect(folder.out).toBe(all.out);
		expect(folder.err).toBe(all.err);
	}, 30_000);

	// Each command, with what it needs besides the files.
	const COMMANDS: Array<[string, (files: string) => string[]]> = [
		["check", (files) => ["check", files, "--skip-db", "--format", "json"]],
		["format", (files) => ["format", files, "--check"]],
		["build", (files) => ["build", files, "--skip-db"]],
		["shop", (files) => ["shop", files, "--skip-db", "--format", "json"]],
		[
			"db sync",
			(files) => [
				"db",
				"sync",
				files,
				"--dry-run",
				"--db",
				join(project, "ingredients.yaml"),
			],
		],
		[
			"suggest",
			(files) => [
				"suggest",
				"--pattern",
				files,
				"--with",
				"flour",
				"--skip-db",
				"--json",
			],
		],
	];

	for (const [name, args] of COMMANDS) {
		it(`gram ${name} recettes/ reads like gram ${name} "recettes/**/*.gram"`, () => {
			const folder = gram(...args("recettes/"));
			const glob = gram(...args("recettes/**/*.gram"));
			expect(folder.err).not.toContain("EISDIR");
			expect(folder.code).toBe(glob.code);
			expect(folder.out).toBe(glob.out);
			expect(folder.err).toBe(glob.err);
		}, 30_000);
	}

	it("gram suggest finds the recipes of a folder", () => {
		const { out } = gram(
			"suggest",
			"--pattern",
			"recettes",
			"--with",
			"flour",
			"--skip-db",
			"--json",
		);
		expect(JSON.parse(out).map((r: { title: string }) => r.title)).toEqual([
			"Tarte",
		]);
	}, 30_000);
});
