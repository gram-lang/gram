import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";

import { withReadableComments } from "../../lib/shiki-themes";

export const SHIKI_THEMES = {
	light: "github-light",
	dark: "github-dark",
} as const;

// Loaded on demand, like the other grammars, so the TextMate JSON
// stays out of the playground's main chunk.
async function gramLanguage() {
	const { default: grammar } = await import("@gram-lang/parser/textmate");
	return { ...grammar, name: "gram" } as any;
}

async function accessibleGithubDark() {
	const { default: theme } = await import("shiki/themes/github-dark.mjs");
	return withReadableComments(theme);
}

let highlighterPromise: Promise<HighlighterCore> | undefined;

// Shared singleton: the same highlighter instance backs both the
// CodeMirror editor (input) and the plain Shiki-to-HTML output views,
// so the grammar/theme setup only happens once per page load.
export function getHighlighter(): Promise<HighlighterCore> {
	if (!highlighterPromise) {
		highlighterPromise = createHighlighterCore({
			themes: [import("shiki/themes/github-light.mjs"), accessibleGithubDark()],
			langs: [
				gramLanguage(),
				import("shiki/langs/json.mjs"),
				import("shiki/langs/scheme.mjs"),
				import("shiki/langs/markdown.mjs"),
				import("shiki/langs/yaml.mjs"),
			],
			engine: createOnigurumaEngine(import("shiki/wasm")),
		});
	}
	return highlighterPromise;
}
