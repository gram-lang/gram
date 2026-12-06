#!/usr/bin/env bun
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const TEST_FILE_RE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SKIP_DIRS = new Set(["node_modules", "dist", ".git", ".turbo", ".astro"]);

// Start the heaviest suites first (Longest Processing Time scheduling) so the
// critical path never gets stuck waiting on a slow suite started late.
const PRIORITY_ORDER = [
	"packages/cli",
	"packages/language-server",
	"fuzz",
	"packages/parser",
	"packages/kitchen",
	"packages/renderer",
];

function hasTests(dir: string): boolean {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			if (SKIP_DIRS.has(entry.name)) continue;
			if (hasTests(join(dir, entry.name))) return true;
		} else if (entry.isFile() && TEST_FILE_RE.test(entry.name)) {
			return true;
		}
	}
	return false;
}

function discoverWorkspaces(): string[] {
	const pkg = JSON.parse(
		readFileSync(join(ROOT, "package.json"), "utf-8"),
	) as { workspaces?: string[] };
	const dirs: string[] = [];

	for (const pattern of pkg.workspaces ?? []) {
		if (pattern.endsWith("/*")) {
			const base = pattern.slice(0, -2);
			const absBase = join(ROOT, base);
			if (!existsSync(absBase)) continue;
			for (const entry of readdirSync(absBase, { withFileTypes: true })) {
				if (entry.isDirectory()) {
					dirs.push(`${base}/${entry.name}`);
				}
			}
		} else if (existsSync(join(ROOT, pattern))) {
			dirs.push(pattern);
		}
	}

	const withTests = dirs.filter((d) => hasTests(join(ROOT, d)));
	withTests.sort((a, b) => {
		const pa = PRIORITY_ORDER.indexOf(a);
		const pb = PRIORITY_ORDER.indexOf(b);
		if (pa !== -1 || pb !== -1) {
			return (pa === -1 ? 999 : pa) - (pb === -1 ? 999 : pb);
		}
		return a.localeCompare(b);
	});
	return withTests;
}

interface SuiteResult {
	workspace: string;
	exitCode: number;
	durationMs: number;
	output: string;
}

async function runSuite(workspace: string): Promise<SuiteResult> {
	const t0 = performance.now();
	const proc = Bun.spawn(["bun", "test", "--only-failures", workspace], {
		cwd: ROOT,
		stdout: "pipe",
		stderr: "pipe",
		env: process.env,
	});
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	const durationMs = Math.round(performance.now() - t0);
	const output = [stdout, stderr].filter(Boolean).join("\n").trim();
	return { workspace, exitCode, durationMs, output };
}

async function main(): Promise<void> {
	const targets = discoverWorkspaces();
	const envConcurrency = Number(process.env.TEST_CONCURRENCY);
	const concurrency =
		Number.isFinite(envConcurrency) && envConcurrency > 0
			? Math.floor(envConcurrency)
			: Math.max(2, Math.min(8, availableParallelism()));

	console.log(
		`Running ${targets.length} test workspaces in parallel (concurrency=${concurrency})...`,
	);

	const wallStart = performance.now();
	const queue = [...targets];
	const results: SuiteResult[] = [];

	async function worker(): Promise<void> {
		while (queue.length > 0) {
			const workspace = queue.shift();
			if (!workspace) break;
			const res = await runSuite(workspace);
			results.push(res);
			const sec = (res.durationMs / 1000).toFixed(1);
			if (res.exitCode === 0) {
				console.log(`  PASS  ${res.workspace.padEnd(28)} ${sec}s`);
			} else {
				console.error(`  FAIL  ${res.workspace.padEnd(28)} ${sec}s`);
				if (res.output) {
					console.error(res.output);
				}
			}
		}
	}

	await Promise.all(
		Array.from({ length: Math.min(concurrency, targets.length) }, () =>
			worker(),
		),
	);

	const wallSec = ((performance.now() - wallStart) / 1000).toFixed(1);
	const cpuSec = (
		results.reduce((sum, r) => sum + r.durationMs, 0) / 1000
	).toFixed(1);
	const failed = results.filter((r) => r.exitCode !== 0);

	console.log(
		`Done in ${wallSec}s wall-clock (${cpuSec}s cumulative across ${results.length} workspaces).`,
	);

	if (failed.length > 0) {
		console.error(
			`Failed workspaces (${failed.length}): ${failed.map((f) => f.workspace).join(", ")}`,
		);
		process.exit(1);
	}
}

await main();
