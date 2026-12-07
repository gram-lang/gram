import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { views } from "../src/index";
import {
	SHARED_STYLESHEETS,
	folderOf,
	screenStylesheetOf,
} from "../scripts/build-css.mjs";

const REPO_ROOT = join(import.meta.dir, "../../..");
const RENDERER_ROOT = join(import.meta.dir, "..");

const PUBLISHED_NPM_PACKAGES = [
	"analyzer",
	"cli",
	"format",
	"i18n",
	"kitchen",
	"language-server",
	"modules",
	"parser",
	"renderer",
	"scheduler",
] as const;

const PUBLISHED_PACKAGES = [
	...PUBLISHED_NPM_PACKAGES,
	"vscode-extension",
] as const;

describe("licensing and packaging metadata", () => {
	const rootLicense = readFileSync(join(REPO_ROOT, "LICENSE"), "utf8");
	const rootExceptions = readFileSync(
		join(REPO_ROOT, "LICENSE-EXCEPTIONS.md"),
		"utf8",
	);
	const rootMit = readFileSync(join(REPO_ROOT, "LICENSE-MIT"), "utf8");

	it("unifies GPL-3.0-or-later in root and all published package manifests", () => {
		const rootPkg = JSON.parse(
			readFileSync(join(REPO_ROOT, "package.json"), "utf8"),
		) as { license: string };
		expect(rootPkg.license).toBe("GPL-3.0-or-later");

		for (const pkg of PUBLISHED_PACKAGES) {
			const manifest = JSON.parse(
				readFileSync(join(REPO_ROOT, "packages", pkg, "package.json"), "utf8"),
			) as { license: string; files?: string[] };
			expect(manifest.license).toBe("GPL-3.0-or-later");
		}
	});

	it("ships matching LICENSE and LICENSE-EXCEPTIONS.md in every published package", () => {
		for (const pkg of PUBLISHED_PACKAGES) {
			const dir = join(REPO_ROOT, "packages", pkg);
			expect(readFileSync(join(dir, "LICENSE"), "utf8")).toBe(rootLicense);
			expect(readFileSync(join(dir, "LICENSE-EXCEPTIONS.md"), "utf8")).toBe(
				rootExceptions,
			);
		}

		expect(readFileSync(join(RENDERER_ROOT, "LICENSE-MIT"), "utf8")).toBe(
			rootMit,
		);

		for (const pkg of PUBLISHED_NPM_PACKAGES) {
			const manifest = JSON.parse(
				readFileSync(join(REPO_ROOT, "packages", pkg, "package.json"), "utf8"),
			) as { files?: string[] };
			expect(manifest.files).toContain("LICENSE");
			expect(manifest.files).toContain("LICENSE-EXCEPTIONS.md");
			if (pkg === "renderer") {
				expect(manifest.files).toContain("LICENSE-MIT");
			}
		}
	});

	it("names every published package in the output exception package list", () => {
		const match = rootExceptions.match(/running Gram \(([^)]+)\)/);
		expect(match).not.toBeNull();
		const packageList = match?.[1] ?? "";
		for (const pkg of PUBLISHED_NPM_PACKAGES) {
			expect(packageList).toContain(`\`@gram-lang/${pkg}\``);
		}
		expect(packageList).toContain("VS Code extension");
	});

	it("carries a bundler-preserved MIT SPDX header on shipped stylesheets", () => {
		const gramCss = readFileSync(join(RENDERER_ROOT, "dist/gram.css"), "utf8");
		expect(gramCss.startsWith("/*! SPDX-License-Identifier: MIT")).toBe(true);

		const ganttCss = readFileSync(join(RENDERER_ROOT, "gantt.css"), "utf8");
		expect(ganttCss.startsWith("/*! SPDX-License-Identifier: MIT")).toBe(true);
	});

	it("marks every source stylesheet in renderer with MIT SPDX identifier", () => {
		const sourceStylesheets = [
			...SHARED_STYLESHEETS,
			"shared/print.css",
			...views.map((v) => screenStylesheetOf(v.id)),
			...views.map((v) => `views/${folderOf(v.id)}/print.css`),
		];

		for (const relPath of sourceStylesheets) {
			const content = readFileSync(join(RENDERER_ROOT, "src", relPath), "utf8");
			expect(content).toContain("SPDX-License-Identifier: MIT");
		}
	});
});
