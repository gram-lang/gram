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
 * The sentence that asks an AI model to answer in the language `lang` (an
 * ISO 639-1 code; an unknown code is written as given). It opens every
 * prompt of `gram import` and `gram db`.
 */
export function getAiLanguageInstruction(lang = "en"): string {
	const name = LANGUAGE_NAMES[lang] ?? lang;
	return `Respond exclusively in ${name}. All generated text — including category names, tags, ingredient names, and recipe content — must be in ${name}.`;
}
