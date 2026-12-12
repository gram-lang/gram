import { own } from "../own";
import { en, type GramLocale } from "./en";
import { fr } from "./fr";

const dictionaries: Record<string, GramLocale> = {
	en,
	fr,
};

const locales = new Map<string, string>();

/**
 * The most tags `localeOf` remembers. A language server reads the tag an
 * author is still typing (`f`, `fr`, `fr_`…), so the cache drops its oldest
 * entry past this size instead of growing for as long as the server runs.
 */
const LOCALE_CACHE_LIMIT = 64;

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
		if (locales.size >= LOCALE_CACHE_LIMIT) {
			const oldest = locales.keys().next().value;
			if (oldest !== undefined) locales.delete(oldest);
		}
		locales.set(lang, tag);
	}
	return tag;
}

export function getDictionary(lang?: string): GramLocale {
	const code = localeOf(lang).split("-")[0]?.toLowerCase() ?? "en";
	return own(dictionaries, code) || en;
}

export type { GramLocale };
