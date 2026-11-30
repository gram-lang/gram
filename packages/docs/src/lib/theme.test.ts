import { afterEach, describe, expect, test } from "bun:test";
import {
	parseTheme,
	resolveTheme,
	THEME_INIT_SCRIPT,
	THEME_STORAGE_KEY,
} from "./theme";

const g = globalThis as Record<string, unknown>;
const saved = {
	window: g.window,
	document: g.document,
	localStorage: g.localStorage,
};

function fakeBrowser(stored: string | null | Error, prefersLight: boolean) {
	const root = { dataset: {} as Record<string, string> };
	g.window = { matchMedia: () => ({ matches: prefersLight }) };
	g.document = { documentElement: root };
	g.localStorage = {
		getItem: (key: string) => {
			if (stored instanceof Error) throw stored;
			return key === THEME_STORAGE_KEY ? stored : null;
		},
	};
	return root;
}

afterEach(() => Object.assign(g, saved));

describe("THEME_INIT_SCRIPT", () => {
	const cases: [string | null | Error, boolean][] = [];
	for (const stored of [
		"light",
		"dark",
		"",
		null,
		"bogus",
		new Error("blocked"),
	])
		for (const prefersLight of [true, false])
			cases.push([stored, prefersLight]);

	test.each(
		cases,
	)("stored %p, OS prefers light %p: same theme as the helpers", (stored, prefersLight) => {
		const root = fakeBrowser(stored, prefersLight);
		new Function(THEME_INIT_SCRIPT)();
		const expected = resolveTheme(
			parseTheme(stored instanceof Error ? null : stored),
		);
		expect(root.dataset.theme).toBe(expected);
	});
});
