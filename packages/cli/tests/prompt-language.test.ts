import { describe, expect, test } from "bun:test";
import { getAiLanguageInstruction as fromI18n } from "@gram-lang/i18n";
import { getAiLanguageInstruction } from "../src/prompts/language";

describe("getAiLanguageInstruction", () => {
	test("names the language of a known code", () => {
		expect(getAiLanguageInstruction("fr")).toContain(
			"Respond exclusively in French.",
		);
		expect(getAiLanguageInstruction("ja")).toContain("Japanese");
	});

	test("defaults to English", () => {
		expect(getAiLanguageInstruction()).toContain("English");
	});

	test("writes an unknown code as given", () => {
		expect(getAiLanguageInstruction("xx")).toContain(
			"Respond exclusively in xx.",
		);
	});

	// @remove-in: 2.0.0 [i18n-ai-language-instruction]
	test("matches the deprecated export of @gram-lang/i18n", () => {
		for (const lang of ["en", "fr", "de", "zh", "xx"]) {
			expect(getAiLanguageInstruction(lang)).toBe(fromI18n(lang));
		}
	});
});
