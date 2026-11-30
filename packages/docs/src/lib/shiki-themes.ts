// Code-theme fix shared by the docs pages (Markdown code blocks, via
// astro.config.mjs) and the playground (shikiHighlighter.ts), so a code
// sample reads the same in both. It takes the theme as an argument so the
// playground can keep loading github-dark lazily.

import type { ThemeRegistration } from "shiki";

// github-dark's comment token (#6a737d) only clears ~3.8:1 against our code
// background, under the 4.5:1 text minimum. Swapping to the high-contrast
// theme variant fixed that but also recolors `entity.name` (ingredients)
// from purple to orange, breaking the purple used to match the HTML
// preview — so instead this patches just the comment rule's foreground,
// reusing github-dark-high-contrast's own comment color (AAA on our bg),
// and leaves every other scope from github-dark untouched.
export const DARK_COMMENT_COLOR = "#bdc4cc";

export function withReadableComments<T extends ThemeRegistration>(theme: T): T {
	return {
		...theme,
		tokenColors: theme.tokenColors?.map((rule) =>
			Array.isArray(rule.scope) && rule.scope.includes("comment")
				? {
						...rule,
						settings: { ...rule.settings, foreground: DARK_COMMENT_COLOR },
					}
				: rule,
		),
	};
}
