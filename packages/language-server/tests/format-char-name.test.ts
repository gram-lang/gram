import { describe, expect, it } from "bun:test";
import type { TextEdit } from "vscode-languageserver";
import { parseDocument } from "../src/document-state";
import { provideRename } from "../src/features/rename";
import { provideSemanticTokens } from "../src/features/semantic-tokens";
import { offsetToPosition, positionToOffset } from "../src/utils/position";

// The parser leaves out of a name the format characters (`\p{Cf}`) at its
// edges: `&‏Dough` is named `Dough`. A range computed from the name's
// length must step over the mark, or it ends one character short.

const RLM = "‏";

function apply(text: string, edits: TextEdit[]): string {
	const state = parseDocument(text);
	const sorted = [...edits].sort(
		(a, b) =>
			positionToOffset(state.lineStarts, b.range.start) -
			positionToOffset(state.lineStarts, a.range.start),
	);
	let out = text;
	for (const edit of sorted) {
		const start = positionToOffset(state.lineStarts, edit.range.start);
		const end = positionToOffset(state.lineStarts, edit.range.end);
		out = out.slice(0, start) + edit.newText + out.slice(end);
	}
	return out;
}

describe("a format character after a sigil", () => {
	it("renames a reference written with a mark after its `&`", () => {
		const text = `## Prep\n\nMix @flour{100 g} ->&Dough.\n\nUse &${RLM}Dough.\n`;
		const state = parseDocument(text);
		const at = offsetToPosition(state.lineStarts, text.indexOf("Dough") + 1);
		const edit = provideRename(state, at, "Bread", "file:///r.gram");
		const edits = edit?.changes?.["file:///r.gram"] ?? [];
		expect(edits).toHaveLength(2);
		expect(apply(text, edits)).toBe(
			`## Prep\n\nMix @flour{100 g} ->&Bread.\n\nUse &${RLM}Bread.\n`,
		);
	});

	// The start column and length of each token of a one-line document.
	const tokens = (text: string): [number, number][] => {
		const { data } = provideSemanticTokens(parseDocument(text));
		const out: [number, number][] = [];
		let col = 0;
		for (let i = 0; i < data.length; i += 5) {
			col = data[i] === 0 ? col + (data[i + 1] ?? 0) : (data[i + 1] ?? 0);
			out.push([col, data[i + 2] ?? 0]);
		}
		return out;
	};

	it("colors a timer's name and braces past the mark", () => {
		// ~ at 0, mark at 1, `rest` at 2 (4 long), mark at 6, { at 7, } at 14.
		expect(tokens(`~${RLM}rest${RLM}{10 min}\n`)).toEqual([
			[0, 1],
			[2, 4],
			[7, 1],
			[14, 1],
		]);
	});

	it("colors a temperature's name past the mark", () => {
		// ^ at 0, mark at 1, `oven` at 2 (4 long), { at 6, } at 12.
		expect(tokens(`^${RLM}oven{180°C}\n`)).toEqual([
			[0, 1],
			[2, 4],
			[6, 1],
			[12, 1],
		]);
	});
});
