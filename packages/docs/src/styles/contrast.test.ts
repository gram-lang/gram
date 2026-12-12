// Guards the readability of the site's two themes: reads the color tokens of
// global.css as the browser would resolve them and checks the text pairs a
// reader actually meets. Raise a token that fails here; never lower a bound.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(import.meta.dir, "global.css"), "utf8");

/** Declarations of every top-level block whose selector is exactly `selector`, in source order. */
function declarations(selector: string): Record<string, string> {
	const out: Record<string, string> = {};
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	for (const block of css.matchAll(
		new RegExp(`^${escaped} \\{([^}]*)\\}`, "gm"),
	)) {
		for (const d of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
			out[d[1]] = d[2].trim();
		}
	}
	return out;
}

const dark = declarations(":root");
const light = { ...dark, ...declarations(':root[data-theme="light"]') };

function resolve(tokens: Record<string, string>, name: string): string {
	let value = tokens[name];
	for (let i = 0; value?.startsWith("var("); i++) {
		if (i > 10) throw new Error(`${name}: var() cycle`);
		value = tokens[value.slice(4, -1).split(",")[0].trim()];
	}
	if (!value) throw new Error(`${name} is not defined`);
	return value;
}

function rgb(color: string): [number, number, number] {
	const hex = color.match(/^#([0-9a-f]{6})$/i);
	if (hex)
		return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as [
			number,
			number,
			number,
		];
	const hsl = color.match(/^hsl\(\s*([\d.]+),\s*([\d.]+)%,\s*([\d.]+)%\s*\)$/);
	if (hsl) {
		const [h, s, l] = [
			Number(hsl[1]),
			Number(hsl[2]) / 100,
			Number(hsl[3]) / 100,
		];
		const a = s * Math.min(l, 1 - l);
		const f = (n: number) => {
			const k = (n + h / 30) % 12;
			return Math.round(
				255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))),
			);
		};
		return [f(0), f(8), f(4)];
	}
	throw new Error(`unsupported color: ${color}`);
}

function luminance(color: string): number {
	const [r, g, b] = rgb(color).map((v) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)];
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// [what the reader sees, foreground token, background token]
const PAIRS: [string, string, string][] = [
	["body text", "--sl-color-text", "--sl-color-bg"],
	["headings", "--sl-color-white", "--sl-color-bg"],
	["secondary text", "--sl-color-gray-3", "--sl-color-bg"],
	["secondary text on the nav", "--sl-color-gray-3", "--sl-color-bg-nav"],
	["secondary text on code chrome", "--sl-color-gray-3", "--gram-code-chrome"],
	["accent text and links", "--sl-color-text-accent", "--sl-color-bg"],
	["current sidebar entry", "--sl-color-text-invert", "--sl-color-text-accent"],
	["primary button text", "--gram-on-accent", "--sl-color-accent"],
	["primary button text on hover", "--gram-on-accent", "--gram-orange-light"],
	["inline code", "--sl-color-text", "--sl-color-bg-inline-code"],
	["text in code blocks", "--sl-color-text", "--gram-code-bg"],
	[
		"line numbers of the playground editor",
		"--sl-color-gray-3",
		"--gram-code-chrome",
	],
	["strong text of the renderer's views", "--vp-c-text-1", "--vp-c-bg"],
	// MermaidLoader.astro maps these tokens onto Mermaid's theme variables.
	["diagram node text", "--sl-color-white", "--sl-color-accent-low"],
	["diagram secondary node text", "--sl-color-white", "--sl-color-gray-5"],
	["diagram cluster text", "--sl-color-white", "--sl-color-gray-7"],
	["diagram edge labels", "--sl-color-text", "--sl-color-bg-nav"],
];

// Pairs known to fail, each tied to an issue. `test.failing` turns red once
// one passes: then delete its entry.
const KNOWN_FAILURES = new Set<string>([]);

for (const [theme, tokens] of [
	["dark", dark],
	["light", light],
] as const) {
	describe(`${theme} theme`, () => {
		for (const [label, fg, bg] of PAIRS) {
			const run = KNOWN_FAILURES.has(`${theme}/${label}`) ? test.failing : test;
			run(`${label} clears WCAG AA (4.5:1)`, () => {
				expect(
					ratio(resolve(tokens, fg), resolve(tokens, bg)),
				).toBeGreaterThanOrEqual(4.5);
			});
		}
	});
}

describe("dark theme", () => {
	// Near-white text on a near-black ground halates: the strokes seem to bleed.
	test.each([
		["headings", "--sl-color-white"],
		["body text", "--sl-color-text"],
		["strong text of the renderer's views", "--vp-c-text-1"],
	])("%s stay under 15:1", (_label, fg) => {
		expect(
			ratio(resolve(dark, fg), resolve(dark, "--sl-color-bg")),
		).toBeLessThanOrEqual(15);
	});
});

describe("dark theme inline code", () => {
	// A chip much lighter than the page eats the text's contrast: the words in
	// it look washed out next to the sentence around them.
	test("keeps at least 80% of the body text contrast", () => {
		const text = resolve(dark, "--sl-color-text");
		const inText = ratio(text, resolve(dark, "--sl-color-bg"));
		const inChip = ratio(text, resolve(dark, "--sl-color-bg-inline-code"));
		expect(inChip / inText).toBeGreaterThanOrEqual(0.8);
	});
});
