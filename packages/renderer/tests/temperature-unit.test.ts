import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { type ProcessedTemperature, compile } from "@gram-lang/kitchen";
import {
	type ViewSettings,
	describeTemperature,
	formatElement,
	formatTemperature,
	formatTemperatureRange,
	prepareViews,
	render,
	runSheetOptionsOf,
} from "../src/index";

// The `temperatureUnit` view setting (1.7): temperatures shown as written,
// or converted to Celsius or Fahrenheit, with at most one decimal.

const tempOf = (written: string): ProcessedTemperature => {
	const compiled = compile(getAST(`## Bake\n\nBake at ${written}.\n`));
	const token = compiled.sections[0]?.steps[0]?.content.find(
		(c): c is ProcessedTemperature =>
			typeof c === "object" &&
			c !== null &&
			"type" in c &&
			c.type === "temperature",
	);
	if (!token) throw new Error(`no temperature in ${written}`);
	return token;
};

const shown = (
	written: string,
	unit: ViewSettings["temperatureUnit"],
	lang = "en",
) => formatTemperature(tempOf(written), lang, { unit });

describe("describeTemperature", () => {
	it("keeps the temperature as written in source mode", () => {
		expect(describeTemperature(tempOf("^{350°F}"), "en")).toEqual({
			value: "350 °F",
		});
		expect(shown("^{180,5 °C}", "source", "fr")).toBe("180,5 °C");
	});

	it("never converts a temperature already in the chosen unit", () => {
		expect(describeTemperature(tempOf("^{180°C}"), "en", "celsius")).toEqual({
			value: "180 °C",
		});
		expect(describeTemperature(tempOf("^{350°F}"), "en", "fahrenheit")).toEqual(
			{
				value: "350 °F",
			},
		);
	});

	it("converts with at most one decimal, and gives the original", () => {
		expect(describeTemperature(tempOf("^{350°F}"), "en", "celsius")).toEqual({
			value: "176.7 °C",
			original: "350 °F",
		});
		expect(shown("^{180°C}", "fahrenheit")).toBe("356 °F");
		expect(shown("^{31°C}", "fahrenheit")).toBe("87.8 °F");
		expect(shown("^{54.5°C}", "fahrenheit")).toBe("130.1 °F");
		expect(shown("^{0°F}", "celsius")).toBe("-17.8 °C");
		expect(shown("^{32°F}", "celsius")).toBe("0 °C");
	});

	it("writes the decimals of the reader's language", () => {
		expect(shown("^{350°F}", "celsius", "fr")).toBe("176,7 °C");
		expect(shown("^{31°C}", "fahrenheit", "fr")).toBe("87,8 °F");
	});

	it("converts from the value as written, never rounding twice", () => {
		// 87.888 °F is 31.0489 °C: 31.05 once rounded to 0.01, which would read 31.1.
		expect(tempOf("^{87.888°F}").celsius).toBe(31.05);
		expect(shown("^{87.888°F}", "celsius")).toBe("31 °C");
	});

	it("joins a range with an en dash, in both modes", () => {
		expect(shown("^{350-375°F}", "source")).toBe("350–375 °F");
		expect(shown("^{180-200°C}", "source")).toBe("180–200 °C");
		expect(shown("^{350-375°F}", "celsius")).toBe("176.7–190.6 °C");
		expect(shown("^{350-375°F}", "celsius", "fr")).toBe("176,7–190,6 °C");
		expect(formatTemperatureRange(1.5, 2, "°C", "fr")).toBe("1,5–2 °C");
	});

	it("converts a temperature below zero", () => {
		expect(shown("^{-18°C}", "fahrenheit")).toBe("-0.4 °F");
		expect(shown("^{-4°F}", "celsius", "fr")).toBe("-20 °C");
		expect(shown("^{-20 - -18°C}", "fahrenheit")).toBe("-4–-0.4 °F");
		expect(describeTemperature(tempOf("^{-18°C}"), "en", "fahrenheit")).toEqual(
			{
				value: "-0.4 °F",
				original: "-18 °C",
			},
		);
	});

	it("leaves a temperature in words, a spaced sign and an unknown unit as written", () => {
		expect(shown("^{vif}", "fahrenheit")).toBe("vif");
		expect(shown("^{- 5°C}", "fahrenheit")).toBe("- 5°C");
		expect(shown("^{180K}", "fahrenheit")).toBe("180 K");
		expect(describeTemperature(tempOf("^{180}"), "en", "fahrenheit")).toEqual({
			value: "180",
		});
	});

	it("reads a result compiled before 1.7, without celsius", () => {
		const { celsius: _, ...old } = tempOf("^{350°F}");
		expect(formatTemperature(old, "en", { unit: "celsius" })).toBe("176.7 °C");
	});

	it("falls back on celsius when the quantity is missing", () => {
		expect(
			formatTemperature({ unit: "°F", celsius: 180 }, "en", {
				unit: "celsius",
			}),
		).toBe("180 °C");
		expect(
			formatTemperature(
				{
					unit: "°F",
					celsius: 183.61,
					celsiusRange: { min: 176.67, max: 190.56 },
				},
				"en",
				{ unit: "celsius" },
			),
		).toBe("176.7–190.6 °C");
	});
});

describe("a converted temperature in HTML", () => {
	const temp = tempOf("^oven{350°F}(fan)");

	it("has a tooltip with the temperature as the recipe writes it", () => {
		const html = formatElement(temp, "html", { temperatureUnit: "celsius" });
		expect(html).toContain("176.7 °C");
		expect(html).toContain('data-tooltip="Recipe: 350 °F"');
		expect(html).toContain(
			'data-value="350" data-unit="°F" data-celsius="176.67"',
		);
		expect(html).toContain("(fan)");
	});

	it("has no tooltip as written or already in the unit", () => {
		expect(formatElement(temp, "html")).not.toContain("data-tooltip");
		expect(
			formatElement(temp, "html", { temperatureUnit: "fahrenheit" }),
		).not.toContain("data-tooltip");
	});

	it("says Recette in French", () => {
		const html = formatElement(temp, "html", {
			temperatureUnit: "celsius",
			lang: "fr",
		});
		expect(html).toContain("Recette");
		expect(html).toContain("176,7 °C");
	});

	it("is plain in Markdown and text", () => {
		expect(
			formatElement(temp, "md", { temperatureUnit: "celsius" }),
		).not.toContain("Recipe");
		expect(formatElement(temp, "text", { temperatureUnit: "celsius" })).toBe(
			"176.7 °C (fan)",
		);
	});
});

describe("the views follow temperatureUnit", () => {
	const recipe = compile(
		getAST(
			"---\ntitle: Bread\n---\n\n## Bake\n\nBake at ^oven{350-375°F}(fan) for ~{30 min}.\n",
		),
	);
	const view = (
		id: "recipe" | "runSheet",
		format: "html" | "markdown" | "text" | "print",
	) =>
		render(id, prepareViews(recipe, { temperatureUnit: "celsius" }), format) ??
		"";

	for (const id of ["recipe", "runSheet"] as const) {
		for (const format of ["html", "markdown", "text", "print"] as const) {
			it(`${id} in ${format}`, () => {
				const out = view(id, format);
				expect(out).toContain("176.7–190.6 °C");
				// Only the HTML tooltip of the recipe keeps it, as written.
				const visible = out.replace(/ data-tooltip(?:-html)?="[^"]*"/g, "");
				expect(visible).not.toContain("350–375 °F");
			});
		}
	}

	it("keeps the tooltip on screen only", () => {
		expect(view("recipe", "html")).toContain("Recipe: 350–375 °F");
		expect(view("recipe", "print")).not.toContain("Recipe: 350–375 °F");
		expect(view("runSheet", "html")).not.toContain("Recipe: 350–375 °F");
	});

	it("runSheetOptionsOf reads the settings", () => {
		const input = prepareViews(recipe, {
			temperatureUnit: "fahrenheit",
			comments: "hide",
		});
		expect(runSheetOptionsOf(input)).toMatchObject({
			temperatureUnit: "fahrenheit",
			comments: "hide",
		});
	});
});
