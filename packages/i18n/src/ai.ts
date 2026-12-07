const LANGUAGE_NAMES: Record<string, string> = {
	fr: "French",
	en: "English",
	de: "German",
	es: "Spanish",
	it: "Italian",
	pt: "Portuguese",
	nl: "Dutch",
	ja: "Japanese",
	zh: "Chinese",
};

/**
 * The sentence that asks an AI model to answer in the language `lang`.
 *
 * @deprecated Since 1.7.0, will be removed in 2.0.0. (Ref: i18n-ai-language-instruction)
 * A prompt detail of the CLI, which now keeps its own copy: build the
 * instruction in your own prompt code.
 */
export function getAiLanguageInstruction(lang = "en"): string {
	const name = LANGUAGE_NAMES[lang] ?? lang;
	return `Respond exclusively in ${name}. All generated text — including category names, tags, ingredient names, and recipe content — must be in ${name}.`;
}
