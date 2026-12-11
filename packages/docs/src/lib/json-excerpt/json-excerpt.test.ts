import { describe, expect, it } from "bun:test";
import {
	ANY,
	ANY_ARRAY,
	ExcerptSyntaxError,
	matchExcerpt,
	OMIT,
	parseExcerpt,
	projectExcerpt,
} from "./index";

const kinds = (excerpt: string, actual: unknown) =>
	matchExcerpt(excerpt, actual).map((m) => `${m.kind} ${m.path}`);

/** Projection must always produce an excerpt that matches. */
function roundTrip(excerpt: string, actual: unknown): string {
	const projected = projectExcerpt(excerpt, actual);
	expect(matchExcerpt(projected, actual)).toEqual([]);
	expect(projectExcerpt(projected, actual)).toBe(projected);
	return projected;
}

describe("parseExcerpt", () => {
	it("reads plain JSON and trailing commas", () => {
		expect(parseExcerpt('{ "a": [1, 2,], "b": { "c": true, }, }').root).toEqual(
			{ a: [1, 2], b: { c: true } },
		);
	});

	it("reads the three markers (D7)", () => {
		const { root } = parseExcerpt(`{
			"list": [
				// ...
				{ "x": 1 }
				// ...
				// ...
			],
			"rows": [ ... ],
			"meta": /* ... */
		}`);
		expect(root).toEqual({
			list: [OMIT, { x: 1 }, OMIT],
			rows: ANY_ARRAY,
			meta: ANY,
		});
	});

	it("accepts // ... between elements with or without commas", () => {
		expect(parseExcerpt("[1,\n// ...\n2]").root).toEqual([1, OMIT, 2]);
		expect(parseExcerpt("[1\n// ...\n2]").root).toEqual([1, OMIT, 2]);
		expect(parseExcerpt("[\n// ...\n]").root).toEqual([OMIT]);
	});

	it("ignores // ... inside an object (keys may be omitted anyway)", () => {
		expect(parseExcerpt('{ "a": 1,\n// ...\n}').root).toEqual({ a: 1 });
	});

	it("leaves marker-like text inside strings alone", () => {
		expect(
			parseExcerpt('{ "url": "https://x/* ... */", "s": "[ ... ] // ..." }')
				.root,
		).toEqual({ url: "https://x/* ... */", s: "[ ... ] // ..." });
	});

	it("reads a fragment as the body of an object", () => {
		const parsed = parseExcerpt('"scaleFactor": 0.5,\n"title": "Tart"');
		expect(parsed.fragment).toBe(true);
		expect(parsed.root).toEqual({ scaleFactor: 0.5, title: "Tart" });
		expect(parseExcerpt('"just a string"').fragment).toBe(false);
	});

	it("rejects any other comment", () => {
		expect(() => parseExcerpt('{ "a": 1 // the answer\n}')).toThrow(
			ExcerptSyntaxError,
		);
		expect(() => parseExcerpt('{ "a": /* number */ 1 }')).toThrow(
			ExcerptSyntaxError,
		);
		expect(() => parseExcerpt("// ...\n{}")).toThrow(ExcerptSyntaxError);
	});

	it("rejects /* ... */ in key position", () => {
		expect(() => parseExcerpt('{ "a": 1, /* ... */ }')).toThrow(
			/stands for a value/,
		);
	});

	it("reports invalid JSON", () => {
		expect(() => parseExcerpt('{ "a": }')).toThrow(/Invalid JSON excerpt/);
	});
});

describe("matchExcerpt", () => {
	it("D2: shown keys must match, omitted keys and key order do not matter", () => {
		const actual = { a: 1, b: { c: 2, d: 3 }, e: "x" };
		expect(kinds('{ "b": { "d": 3 }, "a": 1 }', actual)).toEqual([]);
		expect(kinds('{ "a": 2, "z": 0 }', actual)).toEqual([
			"value a",
			"missing-key z",
		]);
	});

	it("D2: a missing nested key carries its full path", () => {
		const [m] = matchExcerpt('{ "x": { "y-z": { "w": 1 } } }', {
			x: { "y-z": {} },
		});
		expect(m?.path).toBe('x["y-z"].w');
		expect(m?.message).toContain("absent from the output");
	});

	it("D3: arrays are complete by default", () => {
		const actual = {
			sections: [{ name: "Base" }, { name: "Curd" }, { name: "Tart" }],
		};
		const missing = matchExcerpt(
			'{ "sections": [ { "name": "Base" }, { "name": "Tart" } ] }',
			actual,
		);
		expect(missing.map((m) => m.kind)).toEqual(["array-length"]);
		expect(missing[0]?.message).toContain(
			"excerpt shows 2 element(s), output has 3",
		);
		expect(
			kinds(
				'{ "sections": [ { "name": "Base" },\n// ...\n{ "name": "Tart" } ] }',
				actual,
			),
		).toEqual([]);
	});

	it("D3: // ... may stand at the start, the middle or the end", () => {
		const actual = [1, 2, 3, 4];
		expect(kinds("[\n// ...\n4]", actual)).toEqual([]);
		expect(kinds("[1,\n// ...\n]", actual)).toEqual([]);
		expect(kinds("[1,\n// ...\n3, 4]", actual)).toEqual([]);
		expect(kinds("[1,\n// ...\n3]", actual)).toEqual(["array-order "]);
		expect(kinds("[1,\n// ...\n5]", actual)).toEqual(["value [3]"]);
	});

	it("D3: elements shown out of order", () => {
		expect(kinds("[2, 1]", [1, 2])).toEqual(["array-order "]);
		expect(kinds("[2,\n// ...\n]", [1, 2])).toEqual(["array-order "]);
	});

	it("D3: reports the closest element when a value is wrong", () => {
		const actual = {
			list: [
				{ name: "Flour", grams: 500 },
				{ name: "Sugar", grams: 146 },
			],
		};
		const found = matchExcerpt(
			'{ "list": [ { "name": "Flour", "grams": 500 }, { "name": "Sugar", "grams": 148 } ] }',
			actual,
		);
		expect(found).toHaveLength(1);
		expect(found[0]?.message).toBe("list[1].grams: excerpt 148, output 146");
	});

	it("D3: a shown element that does not exist", () => {
		const found = matchExcerpt('[{ "a": 1 }, { "a": 2 },\n// ...\n]', [
			{ a: 1 },
		]);
		expect(found.map((m) => m.kind)).toEqual(["array-length", "value"]);
		expect(found[1]?.message).toContain("matches no element of the output");
	});

	it("D4: a key shown on a sibling must be shown wherever it exists", () => {
		const actual = {
			shopping_list: [
				{ name: "Flour", bakersPercentage: 100 },
				{ name: "Rosemary", bakersPercentage: 0.8 },
				{ name: "Pan" },
			],
		};
		const found = matchExcerpt(
			`{ "shopping_list": [
				{ "name": "Flour", "bakersPercentage": 100 },
				{ "name": "Rosemary" },
				{ "name": "Pan" }
			] }`,
			actual,
		);
		expect(found.map((m) => m.message)).toEqual([
			"shopping_list[1].bakersPercentage: shown on sibling elements, missing here (output: 0.8)",
		]);
	});

	it("D5: numbers are exact", () => {
		expect(kinds('{ "g": 236.59 }', { g: 236.59 })).toEqual([]);
		expect(kinds('{ "g": 240 }', { g: 236.59 })).toEqual(["value g"]);
		expect(kinds('{ "g": 1 }', { g: "1" })).toEqual(["value g"]);
	});

	it("D6: volatile keys and time-dependent diagnostics are ignored", () => {
		const actual = {
			generator: "gram 1.7.0-dev",
			warnings: [{ code: "START_IN_PAST" }, { code: "DAY_OVERFLOW" }],
		};
		expect(
			kinds(
				'{ "generator": "gram 1.6.4", "warnings": [ { "code": "DAY_OVERFLOW" } ] }',
				actual,
			),
		).toEqual([]);
		expect(kinds('{ "generator": "x" }', {})).toEqual([
			"missing-key generator",
		]);
	});

	it("D7: /* ... */ matches any value, [ ... ] any array", () => {
		const actual = { a: { deep: [1] }, b: [1, 2], c: "x" };
		expect(kinds('{ "a": /* ... */, "b": [ ... ] }', actual)).toEqual([]);
		expect(kinds('{ "c": [ ... ] }', actual)).toEqual(["value c"]);
		expect(kinds('{ "z": /* ... */ }', actual)).toEqual(["missing-key z"]);
	});

	it("compares the serialized output, not the in-memory object", () => {
		expect(kinds('{ "a": 1 }', { a: 1, b: undefined })).toEqual([]);
		expect(kinds('{ "b": null }', { a: 1, b: undefined })).toEqual([
			"missing-key b",
		]);
	});

	it("matches a fragment", () => {
		expect(kinds('"scaleFactor": 0.5', { scaleFactor: 0.5, x: 1 })).toEqual([]);
	});

	it("type mismatches are value mismatches", () => {
		expect(kinds('{ "a": { "b": 1 } }', { a: [1] })).toEqual(["value a"]);
		expect(kinds('{ "a": [1] }', { a: { b: 1 } })).toEqual(["value a"]);
	});
});

describe("projectExcerpt", () => {
	it("refreshes values and keeps only the keys shown, in excerpt order", () => {
		expect(roundTrip('{\n"b": 0,\n"a": 0\n}', { a: 1, b: 2, c: 3 })).toBe(
			'{\n  "b": 2,\n  "a": 1\n}',
		);
	});

	it("drops keys that left the output", () => {
		expect(roundTrip('{\n"a": 0,\n"gone": 0\n}', { a: 1 })).toBe(
			'{\n  "a": 1\n}',
		);
	});

	it("completes a partial array with the siblings' key set", () => {
		const actual = {
			sections: [
				{ name: "Base", steps: 2, id: 1 },
				{ name: "Curd", steps: 3, id: 2 },
				{ name: "Tart", steps: 1, id: 3 },
			],
		};
		const projected = roundTrip(
			'{ "sections": [ { "name": "Base", "steps": 2 }, { "name": "Tart" } ] }',
			actual,
		);
		expect(parseExcerpt(projected).root).toEqual({
			sections: [
				{ name: "Base", steps: 2 },
				{ name: "Curd", steps: 3 },
				{ name: "Tart", steps: 1 },
			],
		});
	});

	it("keeps markers and the shape of arrays with omitted elements", () => {
		const actual = {
			list: [1, 2, 3, 4],
			meta: { x: 1 },
			rows: [9],
			generator: "now",
		};
		const projected = roundTrip(
			'{ "generator": "gram", "list": [1,\n// ...\n5], "meta": /* ... */, "rows": [ ... ] }',
			actual,
		);
		expect(projected).toBe(
			[
				"{",
				'  "generator": "gram",',
				'  "list": [',
				"    1,",
				"    // ...",
				"    4",
				"  ],",
				'  "meta": /* ... */,',
				'  "rows": [ ... ]',
				"}",
			].join("\n"),
		);
	});

	it("drops shown elements that no longer exist", () => {
		expect(parseExcerpt(roundTrip("[1, 2,\n// ...\n]", [1])).root).toEqual([1]);
	});

	it("prints a fragment as a fragment", () => {
		expect(roundTrip('"a": 0,\n"b": [ ... ]', { a: 1, b: [], c: 2 })).toBe(
			'"a": 1,\n"b": [ ... ]',
		);
	});

	it("prints empty containers inline", () => {
		expect(
			roundTrip('{\n"a": [1],\n"b": { "c": 1 }\n}', { a: [], b: {} }),
		).toBe('{\n  "a": [],\n  "b": {}\n}');
	});

	it("keeps each container on one line or several, as it was written", () => {
		const excerpt = [
			"{",
			'  "meta": { "title": "Old" },',
			'  "ids": ["1"],',
			'  "items": [ { "id": "a", "qty": 1 } ],',
			'  "steps": [',
			'    { "id": "s0", "after": [] },',
			"    {",
			'      "id": "s1"',
			"    }",
			"  ]",
			"}",
		].join("\n");
		const actual = {
			meta: { title: "New" },
			ids: ["1", "2"],
			items: [
				{ id: "a", qty: 2 },
				{ id: "b", qty: 3 },
			],
			steps: [
				{ id: "s0", after: ["x"] },
				{ id: "s1", after: [] },
			],
		};
		expect(roundTrip(excerpt, actual)).toBe(
			[
				"{",
				'  "meta": { "title": "New" },',
				'  "ids": ["1", "2"],',
				'  "items": [ { "id": "a", "qty": 2 }, { "id": "b", "qty": 3 } ],',
				'  "steps": [',
				'    { "id": "s0", "after": ["x"] },',
				"    {",
				'      "id": "s1",',
				'      "after": []',
				"    }",
				"  ]",
				"}",
			].join("\n"),
		);
	});

	it("writes an element the excerpt did not show with its siblings' layout", () => {
		const projected = roundTrip('[\n{ "a": 1 }\n]', [{ a: 1 }, { a: 2 }]);
		expect(projected).toBe('[\n  { "a": 1 },\n  { "a": 2 }\n]');
	});

	it("expands a one-line container that now omits elements", () => {
		expect(roundTrip('{ "a": [1,\n// ...\n] }', { a: [1, 2] })).toContain(
			"// ...",
		);
	});
});
