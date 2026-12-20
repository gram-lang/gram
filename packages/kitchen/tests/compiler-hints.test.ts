import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/index";
import { WarningCode, warningInfo } from "../src/warnings";

const compileSteps = (...steps: string[]) => {
	const source = `---\ntitle: T\n---\n\n## Prep\n\n${steps.join("\n\n")}\n`;
	return { source, result: compile(getAST(source)) };
};

const codes = (source: string, code: WarningCode) =>
	compile(getAST(source)).warnings.filter((w) => w.code === code);

// `&name` names an intermediate: on a raw ingredient, `@&name` was meant.
describe("REFERENCE_TO_INGREDIENT", () => {
	const refs = (...steps: string[]) => {
		const { source, result } = compileSteps(...steps);
		return {
			source,
			warnings: result.warnings.filter(
				(w) => w.code === WarningCode.REFERENCE_TO_INGREDIENT,
			),
		};
	};

	it("warns on '&' before a raw ingredient (EN)", () => {
		const { source, warnings } = refs(
			"Mix @flour{500g} with @water{300ml}.",
			"Dust with &flour.",
		);
		expect(warnings).toHaveLength(1);
		const [w] = warnings;
		expect(warningInfo[WarningCode.REFERENCE_TO_INGREDIENT].severity).toBe(
			"warning",
		);
		expect(w?.data).toEqual({ suggestion: "@&flour" });
		expect(w?.message).toContain("@&flour");
		expect(source.slice(w!.loc!.start, w!.loc!.end)).toBe("&flour");
	});

	it("warns with a quantity and a multi-word name (FR)", () => {
		const { source, warnings } = refs(
			"Mélanger la @farine{500g} et le @sucre glace{50g}.",
			"Fleurer avec &farine{20g}.",
			"Saupoudrer de &sucre glace{}.",
		);
		expect(warnings.map((w) => w.data)).toEqual([
			{ suggestion: "@&farine" },
			{ suggestion: "@&sucre glace" },
		]);
		expect(source.slice(warnings[0]!.loc!.start, warnings[0]!.loc!.end)).toBe(
			"&farine{20g}",
		);
	});

	it("ignores the case of the name, and trailing punctuation", () => {
		expect(
			refs("Mix @Flour{500g}.", "Dust with &flour.").warnings,
		).toHaveLength(1);
	});

	it("stays silent on '@&'", () => {
		expect(refs("Mix @flour{500g}.", "Dust with @&flour.").warnings).toEqual(
			[],
		);
	});

	it("stays silent on an intermediate declared by a step (EN and FR)", () => {
		expect(
			refs("Mix @flour{500g} ->&dough.", "Knead &dough.").warnings,
		).toEqual([]);
		expect(
			refs("Pétrir @farine{500g} et @eau{300ml} ->&pâte.", "Étaler la &pâte.")
				.warnings,
		).toEqual([]);
	});

	it("stays silent when the intermediate shares an ingredient's name", () => {
		// `->&chicken` re-declares the name: the reference means the product.
		expect(
			refs("Brown @chicken{1} ->&chicken.", "Serve the &chicken.").warnings,
		).toEqual([]);
	});

	it("stays silent on a section-level intermediate", () => {
		const source =
			"## Dough ->&dough\n\nMix @flour{500g}.\n\n## Bake\n\nBake &dough.\n";
		expect(codes(source, WarningCode.REFERENCE_TO_INGREDIENT)).toEqual([]);
	});

	it("stays silent on an unresolved `@use` binding (EN and FR)", () => {
		expect(
			codes(
				'@use "./stock.gram" as &stock\n\n## Soup\n\nAdd @stock{1}.\n\nPour &stock.\n',
				WarningCode.REFERENCE_TO_INGREDIENT,
			),
		).toEqual([]);
		expect(
			codes(
				'@use "./fond.gram" as &fond\n\n## Sauce\n\nVerser le &fond.\n',
				WarningCode.REFERENCE_TO_INGREDIENT,
			),
		).toEqual([]);
	});

	it("leaves an undefined reference to UNDEFINED_REFERENCE", () => {
		const { result } = compileSteps("Brown the &chicken.");
		expect(result.warnings.map((w) => w.code)).toEqual([
			WarningCode.UNDEFINED_REFERENCE,
		]);
	});

	it("keeps the reference in the compiled recipe", () => {
		const { result } = compileSteps("Mix @flour{500g}.", "Dust with &flour.");
		expect(
			result.sections[0]?.ingredients.map((u) => u.type ?? "ingredient"),
		).toEqual(["ingredient", "reference"]);
	});
});

// Cooklang separates the number from the unit with `%`: `~{15%minutes}`.
describe("INVALID_DURATION suggestion for Cooklang's '%'", () => {
	const timer = (step: string) =>
		compileSteps(step).result.warnings.filter(
			(w) => w.code === WarningCode.INVALID_DURATION,
		);

	it("suggests the duration with a space", () => {
		const [w] = timer("Cook ~{15%min}.");
		expect(w?.data).toEqual({ suggestion: "15 min" });
		expect(w?.message).toContain("~{15 min}");
		expect(timer("Cook ~{15%minutes}.")[0]?.data).toEqual({
			suggestion: "15 minutes",
		});
		expect(timer("Cook ~pasta{1-2 % h}.")[0]?.data).toEqual({
			suggestion: "1-2 h",
		});
	});

	it("suggests nothing for any other refused duration", () => {
		const [w] = timer("Cook ~{1:30}.");
		expect(w).toBeDefined();
		expect(w?.data).toBeUndefined();
	});

	it("suggests nothing when the result would not read either", () => {
		expect(timer("Cook ~{15%foo}.").every((w) => !w.data)).toBe(true);
	});
});

// The same separator on an ingredient left the unit "%g": no mass, no word.
describe("INVALID_UNIT for Cooklang's '%' on an ingredient", () => {
	const units = (step: string) =>
		compileSteps(step).result.warnings.filter(
			(w) => w.code === WarningCode.INVALID_UNIT,
		);

	it("warns and suggests the unit alone (EN and FR)", () => {
		const [w] = units("Mix @flour{200%g}.");
		expect(w?.data).toEqual({ reason: "cooklangSeparator", suggestion: "g" });
		expect(w?.message).toContain("{200 g}");
		expect(units("Ajouter le @lait{1/2 % cup}.")[0]?.data).toEqual({
			reason: "cooklangSeparator",
			suggestion: "cup",
		});
		expect(units("Ajouter le @lait{25%cl}.")[0]?.data).toEqual({
			reason: "cooklangSeparator",
			suggestion: "cl",
		});
	});

	it("stays silent on a relative quantity and on units it does not know", () => {
		expect(units("Mix @flour{500g}.\n\nAdd @salt{2% @&flour}.")).toEqual([]);
		expect(units("Add @garlic{2%cloves}.")).toEqual([]);
		expect(units("Add @chocolate{70 % cacao}.")).toEqual([]);
	});

	it("stays silent when the unit left would not start a unit word", () => {
		// `' cup` reads as a cup, but `{1/2 ' cup}` would no longer parse.
		expect(units("Mix @milk{1/2 %' cup}.")).toEqual([]);
		expect(units("Mix @milk{1/2 %.cup}.")).toEqual([]);
	});
});

// `{2 à 3}`: everything after the first number became the unit "à 3", so the
// 3 is never read, scaled or counted (#384). Whatever the words between the
// numbers, in any language: a range is written with "-".
describe("INVALID_UNIT for a number left at the end of a unit", () => {
	const units = (step: string) =>
		compileSteps(step).result.warnings.filter(
			(w) => w.code === WarningCode.INVALID_UNIT,
		);

	it("warns, and suggests the range when the numbers go up", () => {
		const [w] = units("Mix @a{2 à 3}.");
		expect(w?.data).toEqual({ reason: "numberInUnit", suggestion: "2-3" });
		expect(w?.message).toContain('"à 3"');
		expect(w?.message).toContain("{2-3}");
		expect(units("Add @eggs{2 to 3}.")[0]?.data).toEqual({
			reason: "numberInUnit",
			suggestion: "2-3",
		});
		expect(units("Add @Eier{2 bis zu 3}.")[0]?.data).toEqual({
			reason: "numberInUnit",
			suggestion: "2-3",
		});
		expect(units("Ajouter @ail{2,5 ou 3}.")[0]?.data).toEqual({
			reason: "numberInUnit",
			suggestion: "2,5-3",
		});
	});

	it("warns without a suggestion when it cannot be a range", () => {
		expect(units("Add @a{3 à 2}.")[0]?.data).toEqual({
			reason: "numberInUnit",
		});
	});

	it("keeps the quantity as written: nothing is guessed", () => {
		const { result } = compileSteps("Mix @a{2 à 3}.");
		const usage = result.sections[0]?.steps[0]?.content.find(
			(c) => typeof c === "object" && "id" in c,
		);
		expect(usage).toMatchObject({ qty: 2, unit: "à 3" });
	});

	// A range with a unit and a packet size have the same shape, and no list
	// of words tells them apart (#384): both warn, neither gets a fix (#472).
	it("warns without a suggestion when the unit goes on after the number", () => {
		for (const step of [
			"Add @sugar{2 to 3 tbsp}.",
			"Ajouter le @sucre{2 à 3 c. à soupe}.",
			"Add @a{2 à 3 g}.",
			"Add @yeast{1 sachet de 7.5 g}.",
			"Add @tomatoes{1 tin of 400 g}.",
			"Add @tomatoes{1 boîte de 400g}.",
		]) {
			const found = units(step);
			expect(found.map((w) => w.data)).toEqual([{ reason: "numberInUnit" }]);
		}
		const [w] = units("Add @sugar{2 to 3 tbsp}.");
		expect(w?.message).toContain('"to 3 tbsp"');
		expect(w?.message).toContain("holds a number");
	});

	it("keeps a quantity with a number inside its unit as written", () => {
		const { result } = compileSteps("Add @sugar{2 to 3 tbsp}.");
		const usage = result.sections[0]?.steps[0]?.content.find(
			(c) => typeof c === "object" && "id" in c,
		);
		expect(usage).toMatchObject({ qty: 2, unit: "to 3 tbsp" });
	});

	it("stays silent on a number glued to a word of the unit", () => {
		expect(units("Add @flour{500 g T45}.")).toEqual([]);
		expect(units("Add @flour{1 sack T65 flour}.")).toEqual([]);
	});

	it("stays silent on units holding no number, and on real ranges", () => {
		expect(units("Add @sugar{2 càs}.")).toEqual([]);
		expect(units("Add @salt{a pinch}.")).toEqual([]);
		expect(units("Add @salt{to taste}.")).toEqual([]);
		expect(units("Add @a{2-3}.\n\nAdd @b{2 - 3}.")).toEqual([]);
	});

	it("leaves two quantities to their own reason", () => {
		expect(units("Mix @flour{1 cup 5 tbsp}.")[0]?.data).toMatchObject({
			reason: "twoQuantities",
		});
	});
});

// `~{25 à 30 min}` was refused as an unknown unit "à": the words between the
// two durations are the range, written with "-" (#384).
describe("INVALID_DURATION for a range written in words", () => {
	const problems = (step: string) =>
		compileSteps(step).result.warnings.filter(
			(w) =>
				w.code === WarningCode.INVALID_DURATION ||
				w.code === WarningCode.INVALID_UNIT,
		);

	it("suggests the range with '-', whatever the words", () => {
		const [w] = problems("Wait ~{25 à 30 min}.");
		expect(w?.code).toBe(WarningCode.INVALID_DURATION);
		expect(w?.data).toEqual({ suggestion: "25-30 min" });
		expect(w?.message).toContain("~{25-30 min}");
		expect(problems("Wait ~{25 to 30 min}.")[0]?.data).toEqual({
			suggestion: "25-30 min",
		});
		expect(problems("Warten ~{25 bis zu 30 min}.")[0]?.data).toEqual({
			suggestion: "25-30 min",
		});
		expect(problems("Cuire ~{1h30 à 2h}.")[0]?.data).toEqual({
			suggestion: "1h30-2h",
		});
		expect(problems("Wait ~{25 min à 30 min}.")[0]?.data).toEqual({
			suggestion: "25 min - 30 min",
		});
	});

	it("leaves the timer refused: nothing is guessed", () => {
		const { result } = compileSteps("Wait ~{25 à 30 min}.");
		const timer = result.sections[0]?.steps[0]?.content.find(
			(c) => typeof c === "object" && "type" in c && c.type === "timer",
		);
		expect(timer).toEqual({ type: "timer", raw: "25 à 30 min" });
	});

	it("keeps INVALID_UNIT when the range would not read either", () => {
		const [w] = problems("Wait ~{30 à 25 min}.");
		expect(w?.code).toBe(WarningCode.INVALID_UNIT);
		expect(problems("Wait ~{3 bananas}.")[0]?.code).toBe(
			WarningCode.INVALID_UNIT,
		);
	});
});

// Since 1.6.0 an alias is glued to the colon: a blank after it closes the
// name, and the alias and the quantity become text.
describe("ALIAS_AFTER_BLANK", () => {
	const aliases = (...steps: string[]) => {
		const { source, result } = compileSteps(...steps);
		return {
			source,
			warnings: result.warnings.filter(
				(w) => w.code === WarningCode.ALIAS_AFTER_BLANK,
			),
		};
	};

	it("warns on a one-word name, from the name to the closing brace", () => {
		const { source, warnings } = aliases("Add @salt: fine{2 g}.");
		expect(warnings).toHaveLength(1);
		const [w] = warnings;
		expect(warningInfo[WarningCode.ALIAS_AFTER_BLANK].severity).toBe("warning");
		expect(w?.item).toBe("salt");
		expect(w?.data).toEqual({
			kind: "ingredient",
			name: "salt",
			alias: "fine",
			suggestion: "@salt:fine{2 g}",
		});
		expect(w?.message).toBe(
			'"@salt: fine{2 g}" is read as "salt" then text: an alias is glued to the colon. Write @salt:fine{2 g} if "fine" is the name to show; as written, {2 g} is not counted.',
		);
		expect(source.slice(w!.loc!.start, w!.loc!.end)).toBe("@salt: fine{2 g}");
	});

	it("warns on a multi-word name, whatever the blanks", () => {
		const { source, warnings } = aliases(
			"Add @dry white wine: wine{10 ml} and stir.",
			"Add @fleur  de sel:\tsel{1 g}.",
		);
		expect(warnings.map((w) => w.data)).toEqual([
			{
				kind: "ingredient",
				name: "dry white wine",
				alias: "wine",
				suggestion: "@dry white wine:wine{10 ml}",
			},
			{
				kind: "ingredient",
				name: "fleur de sel",
				alias: "sel",
				suggestion: "@fleur de sel:sel{1 g}",
			},
		]);
		expect(source.slice(warnings[0]!.loc!.start, warnings[0]!.loc!.end)).toBe(
			"@dry white wine: wine{10 ml}",
		);
	});

	it("warns on cookware, a bare one carrying an empty quantity", () => {
		const { source, warnings } = aliases("Heat #big pan: hot{} now.");
		expect(warnings).toHaveLength(1);
		expect(warnings[0]?.data).toEqual({
			kind: "cookware",
			name: "big pan",
			alias: "hot",
			suggestion: "#big pan:hot{}",
		});
		expect(warnings[0]?.message).toContain("{} is not read");
		expect(source.slice(warnings[0]!.loc!.start, warnings[0]!.loc!.end)).toBe(
			"#big pan: hot{}",
		);
	});

	it("keeps the modifiers in the suggestion", () => {
		expect(aliases("Add @?salt: fine{2 g}.").warnings[0]?.data).toEqual({
			kind: "ingredient",
			name: "salt",
			alias: "fine",
			suggestion: "@?salt:fine{2 g}",
		});
	});

	it("stays silent when nothing was lost", () => {
		expect(
			aliases(
				"Add @salt:fine{2 g}.",
				"Add @salt: then add @pepper{1 g}.",
				"Add @salt{2 g}: then stir.",
				"Heat #pan{}: hot{} now.",
				"Heat #pan: then add oil.",
				"Add @salt,pepper: mix{} well.",
			).warnings,
		).toEqual([]);
	});

	it("flags the slip when the glued braces hold no valid quantity", () => {
		// Such braces were a parse error once glued, so the fix would have
		// broken the recipe (found by the fuzzer). Since 1.8.0 they are kept
		// as written (INVALID_QUANTITY, #385): gluing the alias is safe.
		const { warnings } = aliases(
			"Add @s=alt: fine{\u{1F469}\u200D\u{1F373}2 g} and stir.",
		);
		expect(warnings.map((w) => w.data)).toEqual([
			expect.objectContaining({
				suggestion: "@s=alt:fine{\u{1F469}\u200D\u{1F373}2 g}",
			}),
		]);
	});

	it("warns with no suggestion when the alias holds a colon", () => {
		// An alias stops at the next colon, so no glued form keeps the
		// quantity: the slip is flagged all the same (#466), with no fix.
		const { source, warnings } = aliases(
			"Mix @salt: fine: grey{2 g} now.",
			"Mix @salt: a:b{2 g} now.",
			"Mix @salt: fine:{2 g} now.",
			"Mix @dry biscuits : 1 pack:dry biscuits : 1 pack{} now.",
			"Heat #pan: big: hot{} now.",
		);
		expect(warnings.map((w) => w.data)).toEqual([
			{ kind: "ingredient", name: "salt", alias: "fine: grey" },
			{ kind: "ingredient", name: "salt", alias: "a:b" },
			{ kind: "ingredient", name: "salt", alias: "fine:" },
			{
				kind: "ingredient",
				name: "dry biscuits",
				alias: "1 pack:dry biscuits : 1 pack",
			},
			{ kind: "cookware", name: "pan", alias: "big: hot" },
		]);
		expect(warnings[0]?.message).toBe(
			'"@salt: fine: grey{2 g}" is read as "salt" then text: an alias is glued to the colon and stops at the next one. As written, {2 g} is not counted.',
		);
		expect(warnings[4]?.message).toContain("{} is not read");
		expect(source.slice(warnings[3]!.loc!.start, warnings[3]!.loc!.end)).toBe(
			"@dry biscuits : 1 pack:dry biscuits : 1 pack{}",
		);
	});

	it("stays silent on a colon at the end of the line", () => {
		expect(aliases("Season with @salt: ").warnings).toEqual([]);
		expect(aliases("Season with @salt:\nthen @pepper{1 g}.").warnings).toEqual(
			[],
		);
	});
});
