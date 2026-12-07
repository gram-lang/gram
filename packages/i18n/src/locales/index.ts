import { en, type GramLocale } from "./en";
import { fr } from "./fr";

const dictionaries: Record<string, GramLocale> = {
	en,
	fr,
};

const locales = new Map<string, string>();

/**
 * A BCP 47 tag that every locale-aware function accepts (`toLocaleLowerCase`,
 * `Intl.DateTimeFormat`…), for a `lang` as a caller writes it. A POSIX locale
 * reads as its tag (`fr_FR` is `fr-FR`, `en_US.UTF-8` is `en-US`). No tag, or
 * one that names no locale (`C`, `POSIX`, `not a tag`), is `en`: a language
 * the renderer cannot read never makes it throw.
 */
export function localeOf(lang?: string): string {
	if (!lang) return "en";
	let tag = locales.get(lang);
	if (tag === undefined) {
		const bcp47 = lang.replace(/[.@].*$/, "").replace(/_/g, "-");
		tag = "en";
		if (!/^(C|POSIX)$/i.test(bcp47)) {
			try {
				tag = Intl.getCanonicalLocales(bcp47)[0] ?? "en";
			} catch {
				// Not a tag: the default case rules, as `getDictionary` reads it.
			}
		}
		locales.set(lang, tag);
	}
	return tag;
}

export function getDictionary(lang?: string): GramLocale {
	const code = localeOf(lang).split("-")[0]?.toLowerCase() ?? "en";
	return dictionaries[code] || en;
}

export type { GramLocale };
