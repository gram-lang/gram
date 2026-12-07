import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "@gram-lang/kitchen";
import { analyze } from "../src/index";
import { checkAnalyzerOptions } from "../src/options";
import { AnalyzerOptionsSchema } from "../src/schemas";

// What `analyze()` did with zod (`AnalyzerOptionsSchema.parse(options || {})`),
// to hold the plain guard to the same accepts and refusals.
function viaZod(options: unknown) {
	const result = AnalyzerOptionsSchema.safeParse(options || {});
	return result.success ? { ok: result.data } : { refused: true };
}

function viaGuard(options: unknown) {
	try {
		return { ok: checkAnalyzerOptions(options) };
	} catch (error) {
		expect(error).toBeInstanceOf(TypeError);
		return { refused: true };
	}
}

const CASES: unknown[] = [
	undefined,
	null,
	0,
	"",
	false,
	{},
	{ enableMassStandardization: true },
	{ enableMassStandardization: false, enableYieldCalculation: true },
	{ enableNutritionalEstimation: true, enableBakersMath: false },
	{ bakersReference: "flour", lang: "fr" },
	{ portions: 4 },
	{ portions: 0.5 },
	{ unknown: 1, enableBakersMath: true },
	{ portions: undefined, lang: undefined },
	// Refused.
	"options",
	42,
	true,
	[],
	[{ portions: 2 }],
	{ enableMassStandardization: "yes" },
	{ enableYieldCalculation: 1 },
	{ enableBakersMath: null },
	{ bakersReference: 3 },
	{ lang: ["fr"] },
	{ portions: 0 },
	{ portions: -2 },
	{ portions: "4" },
	{ portions: Number.NaN },
	{ portions: Number.POSITIVE_INFINITY },
	{ portions: null },
	{ portions: 2, lang: 1 },
];

describe("checkAnalyzerOptions", () => {
	it("accepts and refuses what the zod schema does, and drops unknown keys", () => {
		for (const options of CASES) {
			expect({ options, ...viaGuard(options) }).toEqual({
				options,
				...viaZod(options),
			});
		}
	});

	it("names every key at fault", () => {
		expect(() => checkAnalyzerOptions({ portions: -1, lang: 1 })).toThrow(
			"Invalid analyzer options: lang: expected a string; portions: expected a positive number.",
		);
	});

	it("is what analyze() runs on its options", () => {
		const compiled = compile(getAST("## Mix\n\nAdd @flour{100 g}.\n"));
		expect(() => analyze(compiled, {}, { portions: 0 })).toThrow(TypeError);
		expect(() => analyze(compiled, {}, { lang: "fr" })).not.toThrow();
	});
});
