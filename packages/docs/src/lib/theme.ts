// The site's theme logic, in one place. Two page paths need it before first
// paint (Layout.astro for the homepage, blog and playground; ThemeSelect.astro
// inside Starlight pages), and the theme selector needs it again on change.
//
// The storage contract is Starlight's own: the `starlight-theme` key holds
// "light" or "dark", and an empty or missing value means "auto" (follow the
// OS), so the choice carries over between Starlight and custom pages.

export type Theme = "light" | "dark" | "auto";

export const THEME_STORAGE_KEY = "starlight-theme";

export const parseTheme = (value: unknown): Theme =>
	value === "light" || value === "dark" ? value : "auto";

export const readStoredTheme = (): Theme => {
	try {
		return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
	} catch {
		return "auto";
	}
};

export const storeTheme = (theme: Theme): void => {
	try {
		localStorage.setItem(THEME_STORAGE_KEY, theme === "auto" ? "" : theme);
	} catch {
		// Storage blocked (private mode, disabled site data): the choice holds for this page only.
	}
};

export const resolveTheme = (theme: Theme): "light" | "dark" =>
	theme === "auto"
		? window.matchMedia("(prefers-color-scheme: light)").matches
			? "light"
			: "dark"
		: theme;

export const applyTheme = (theme: Theme): void => {
	document.documentElement.dataset.theme = resolveTheme(theme);
};

/**
 * Inline, render-blocking script that sets `data-theme` before first paint,
 * to avoid a flash of the wrong theme. It cannot import the helpers above
 * (it runs before any module loads), so it restates them in plain ES5; the
 * `theme.test.ts` suite checks both agree.
 */
export const THEME_INIT_SCRIPT = `(function () {
  var stored = null;
  try { stored = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)}); } catch (e) {}
  var theme = stored === "light" || stored === "dark" ? stored : "auto";
  document.documentElement.dataset.theme = theme === "auto"
    ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
    : theme;
})();`;
