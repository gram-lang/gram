import { describe, expect, it } from "bun:test";
import { formatGram } from "@gram-lang/format";
import type { TemperatureAST } from "@gram-lang/parser";
import { collectTemperatures } from "@gram-lang/modules/lint";
import { type TextEdit, TextDocumentEdit } from "vscode-languageserver";
import { parseDocument } from "../src/document-state";
import { provideCodeActions } from "../src/features/code-actions";
import { provideCompletions } from "../src/features/completions";
import { provideHover } from "../src/features/hover";
import { provideInlayHints } from "../src/features/inlay-hints";
import { offsetToPosition } from "../src/utils/position";
import {
	convertibleTemperature,
	formatTemperatureForSource,
	temperatureBraceSpan,
} from "../src/utils/temperatures";
import { readProjectConfigSync } from "../src/utils/project-config";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The temperature tooling of the editor (1.7): hover, units, refactors and
// inlay hints, all from the AST, without an ingredient database.

const URI = "file:///recipe.gram";

const recipe = (body: string) =>
	`---\ntitle: Bread\n---\n\n## Bake\n\n${body}\n`;

const firstTemperature = (text: string): TemperatureAST => {
	const state = parseDocument(text);
	const temp = collectTemperatures(state.ast!)[0];
	if (!temp) throw new Error("no temperature");
	return temp;
};

/** The position one character into the first occurrence of `needle`. */
const positionOf = (text: string, needle: string, into = 1) =>
	offsetToPosition(parseDocument(text).lineStarts, text.indexOf(needle) + into);

const applyEdits = (text: string, edits: TextEdit[]) => {
	const state = parseDocument(text);
	const offset = (p: { line: number; character: number }) =>
		(state.lineStarts[p.line] ?? 0) + p.character;
	return [...edits]
		.sort((a, b) => offset(b.range.start) - offset(a.range.start))
		.reduce(
			(acc, e) =>
				acc.slice(0, offset(e.range.start)) +
				e.newText +
				acc.slice(offset(e.range.end)),
			text,
		);
};

const actionsAt = (
	text: string,
	needle: string,
	context: { documentChanges?: boolean } = {},
) => {
	const position = positionOf(text, needle);
	return provideCodeActions(
		parseDocument(text),
		{ start: position, end: position },
		[],
		URI,
		{},
		undefined,
		context,
	);
};

describe("temperatureBraceSpan", () => {
	it("finds the braces after the name, never a brace of the note", () => {
		const text = "^oven{180°C}(mode } x)";
		const span = temperatureBraceSpan(
			`${recipe(text)}`,
			firstTemperature(recipe(text)),
		);
		const base = recipe(text).indexOf("^oven");
		expect(span).toEqual({ open: base + 5, close: base + 11 });
	});
});

describe("formatTemperatureForSource", () => {
	const source = (written: string) => {
		const conv = convertibleTemperature(
			firstTemperature(recipe(`Bake at ${written}.`)),
		);
		return conv
			? formatTemperatureForSource(conv, conv.oppositeScale)
			: undefined;
	};

	it("writes canonical .gram: a decimal point, an ASCII hyphen, no space", () => {
		expect(source("^{350°F}")).toBe("176.7°C");
		expect(source("^{180°C}")).toBe("356°F");
		expect(source("^{350-375°F}")).toBe("176.7-190.6°C");
		expect(source("^{180,5 c}")).toBe("356.9°F");
	});

	it("writes a result below zero with its sign, a range with one spaced", () => {
		expect(source("^{0°F}")).toBe("-17.8°C");
		expect(source("^{-18°C}")).toBe("-0.4°F");
		expect(source("^{-4--0.4°F}")).toBe("-20 - -18°C");
		expect(source("^{14-50°F}")).toBe("-10 - 10°C");
	});

	it("has nothing for words or an unknown unit", () => {
		expect(source("^{vif}")).toBeUndefined();
		expect(source("^{180K}")).toBeUndefined();
	});
});

describe("hover on a temperature", () => {
	const hover = (body: string, needle: string) => {
		const text = recipe(body);
		const h = provideHover(parseDocument(text), positionOf(text, needle), {});
		return h ? (h.contents as { value: string }).value : null;
	};

	it("shows it in the other scale", () => {
		expect(hover("Bake at ^{180°C}.", "^{")).toBe("**`^{180°C}`** → 356 °F");
		expect(hover("Bake at ^{350-375°F}.", "^{")).toBe(
			"**`^{350-375°F}`** → 176.7–190.6 °C",
		);
	});

	it("writes the decimals of the recipe's language", () => {
		const text =
			"---\ntitle: Pain\nlanguage: fr\n---\n\n## Cuire\n\nCuire à ^{350°F}.\n";
		const h = provideHover(parseDocument(text), positionOf(text, "^{"), {});
		expect((h!.contents as { value: string }).value).toContain("176,7 °C");
	});

	it("says nothing on words", () => {
		expect(hover("Sear over ^{vif}.", "^{")).toBeNull();
	});
});

describe("unit completion in a temperature", () => {
	it("offers only °C and °F", () => {
		const text = recipe("Bake at ^{180 ");
		const labels = provideCompletions(
			parseDocument(text),
			{},
			"Bake at ^{180 ",
		).map((c) => c.label);
		expect(labels).toEqual(["°C", "°F"]);
		expect(
			provideCompletions(parseDocument(text), {}, "Bake at ^oven{180 ").map(
				(c) => c.label,
			),
		).toEqual(["°C", "°F"]);
	});

	it("still offers the time units in a timer", () => {
		const labels = provideCompletions(
			parseDocument(recipe("")),
			{},
			"Wait ~{10 ",
		).map((c) => c.label);
		expect(labels).toContain("min");
		expect(labels).not.toContain("°C");
	});
});

describe("temperature refactors", () => {
	it("converts the one under the cursor, keeping the name and the note", () => {
		const text = recipe("Bake at ^oven{350°F}(fan).");
		const actions = actionsAt(text, "^oven");
		expect(actions.map((a) => a.title)).toEqual(["Convert to °C (176.7°C)"]);
		const edits = actions[0]!.edit!.changes![URI]!;
		expect(applyEdits(text, edits)).toBe(
			recipe("Bake at ^oven{176.7°C}(fan)."),
		);
	});

	it("needs no ingredient database", () => {
		expect(actionsAt(recipe("Bake at ^{180°C}."), "^{")).toHaveLength(1);
	});

	it("converts the whole file when it has at least two in the same scale", () => {
		const text = recipe(
			"Bake at ^{350°F}.\n\nThen at ^{400°F}(fan).\n\nKeep at ^{90°C}.",
		);
		const actions = actionsAt(text, "^{350");
		expect(actions.map((a) => a.title)).toEqual([
			"Convert to °C (176.7°C)",
			"Convert all temperatures in file to °C (2)",
		]);
		const result = applyEdits(text, actions[1]!.edit!.changes![URI]!);
		expect(result).toBe(
			recipe(
				"Bake at ^{176.7°C}.\n\nThen at ^{204.4°C}(fan).\n\nKeep at ^{90°C}.",
			),
		);
		// What it writes is already formatted.
		expect(formatGram(result).content).toBe(result);
	});

	it("converts a temperature below zero, in a form Gram reads back", () => {
		const [action] = actionsAt(recipe("Chill to ^{0°F}."), "^{");
		const change = action!.edit!.changes![URI]![0]!;
		expect(change.newText).toBe("-17.8°C");
		const written = recipe("Chill to ^{-17.8°C}.");
		expect(formatGram(written).content).toBe(written);
	});

	it("offers nothing on words or away from a temperature", () => {
		expect(actionsAt(recipe("Sear over ^{vif}."), "^{")).toEqual([]);
		expect(actionsAt(recipe("Chill to ^{- 5°C}."), "^{")).toEqual([]);
		expect(actionsAt(recipe("Bake at ^{180°C}."), "Bake")).toEqual([]);
	});

	it("follows documentChanges", () => {
		const [action] = actionsAt(recipe("Bake at ^{180°C}."), "^{", {
			documentChanges: true,
		});
		const change = action!.edit!.documentChanges![0] as TextDocumentEdit;
		expect(TextDocumentEdit.is(change)).toBe(true);
		expect(change.textDocument.uri).toBe(URI);
		expect(change.edits[0]).toMatchObject({ newText: "356°F" });
	});
});

describe("temperature inlay hints", () => {
	const text = recipe(
		"Bake at ^{350°F}(fan), then keep at ^{90°C}.\n\nSear over ^{vif}.",
	);
	const hints = (unit?: "source" | "celsius" | "fahrenheit") =>
		provideInlayHints(parseDocument(text), undefined, undefined, unit).filter(
			(h) => String(h.label).startsWith("= "),
		);

	it("are off as written, and by default", () => {
		expect(hints()).toEqual([]);
		expect(hints("source")).toEqual([]);
	});

	it("show only the temperatures written in the other scale", () => {
		expect(hints("celsius").map((h) => h.label)).toEqual(["= 176.7 °C"]);
		expect(hints("fahrenheit").map((h) => h.label)).toEqual(["= 194 °F"]);
	});

	it("sit after the note", () => {
		const [hint] = hints("celsius");
		const end = text.indexOf("(fan)") + "(fan)".length;
		expect(hint!.position).toEqual(positionOf(text, "(fan)", "(fan)".length));
		expect(text.slice(end, end + 1)).toBe(",");
	});

	it("need no compiled metrics", () => {
		const state = parseDocument(text);
		const bare = { ...state, compilation: undefined };
		expect(
			provideInlayHints(bare, undefined, undefined, "celsius").map(
				(h) => h.label,
			),
		).toEqual(["= 176.7 °C"]);
	});
});

describe("the project's temperatureUnit", () => {
	it("is read from .gram/config.yaml, and a bad value is left out", () => {
		const root = mkdtempSync(join(tmpdir(), "gram-lsp-temperature-"));
		try {
			mkdirSync(join(root, ".gram"));
			writeFileSync(
				join(root, ".gram", "config.yaml"),
				"temperatureUnit: celsius\n",
			);
			expect(readProjectConfigSync(root).temperatureUnit).toBe("celsius");
			writeFileSync(
				join(root, ".gram", "config.yaml"),
				"temperatureUnit: kelvin\n",
			);
			expect(readProjectConfigSync(root).temperatureUnit).toBeUndefined();
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});
