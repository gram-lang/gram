<script setup lang="ts">
// The `ingredients.yaml` tab: a CodeMirror 6 editor with Shiki YAML syntax
// highlighting, matching GramEditor.vue. The raw YAML text loads the first
// time the tab opens, in a chunk of its own, and YAML parsing is lazy-loaded
// only when the user edits.
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
} from "@codemirror/commands";
import {
	type Diagnostic,
	forceLinting,
	lintGutter,
	linter,
} from "@codemirror/lint";
import { Compartment, EditorState } from "@codemirror/state";
import {
	EditorView,
	highlightActiveLine,
	keymap,
	lineNumbers,
} from "@codemirror/view";
import type { HighlighterCore } from "shiki/core";
import { inject, onMounted, onUnmounted, ref, watch, type Ref } from "vue";
import { shikiHighlightExtension } from "./codemirror/shikiHighlightExtension";
import { getHighlighter, SHIKI_THEMES } from "./shikiHighlighter";
import { useI18n } from "./useI18n";

const props = defineProps<{
	source: string | null;
	dirty: boolean;
	error: string | null;
	errorOffset: number | null;
}>();

const emit = defineEmits<{
	loaded: [raw: string];
	change: [raw: string];
	reset: [];
}>();

const isDark = inject<Ref<boolean>>("isDark")!;
// biome-ignore lint/correctness/noUnusedVariables: t is used in the <template> block below, which Biome's Vue support doesn't see.
const { t } = useI18n();

const editorContainer = ref<HTMLDivElement | null>(null);
let view: EditorView | undefined;
let highlighter: HighlighterCore | undefined;
const highlightCompartment = new Compartment();

function currentTheme(): string {
	return isDark.value ? SHIKI_THEMES.dark : SHIKI_THEMES.light;
}

const editorTheme = EditorView.theme({
	"&": {
		height: "100%",
		backgroundColor: "var(--gram-code-bg)",
		fontSize: "13px",
	},
	".cm-scroller": {
		fontFamily: "var(--sl-font-mono), monospace",
		fontVariantLigatures: "none",
		overflow: "auto",
	},
	".cm-content": {
		padding: "12px 0 16px",
	},
	".cm-gutters": {
		backgroundColor: "var(--gram-code-chrome)",
		color: "var(--sl-color-gray-3)",
		border: "none",
	},
	"&.cm-focused": {
		outline: "none",
		boxShadow: "inset 0 0 0 1px var(--sl-color-accent-high)",
	},
});

function currentDiagnostics(): Diagnostic[] {
	if (!props.error || !view) return [];
	const docLen = view.state.doc.length;
	const from = Math.min(Math.max(props.errorOffset ?? 0, 0), docLen);
	const line = view.state.doc.lineAt(from);
	const to = Math.max(from, line.to);
	return [
		{
			from: line.from,
			to,
			severity: "error",
			message: props.error,
		},
	];
}

onMounted(async () => {
	const [raw, hl] = await Promise.all([
		props.source !== null
			? Promise.resolve(props.source)
			: import("./ingredients.yaml?raw").then((m) => m.default),
		getHighlighter(),
	]);
	highlighter = hl;
	if (props.source === null) {
		emit("loaded", raw);
	}
	if (!editorContainer.value) return;

	view = new EditorView({
		state: EditorState.create({
			doc: raw,
			extensions: [
				lineNumbers(),
				highlightActiveLine(),
				EditorView.lineWrapping,
				EditorView.contentAttributes.of({
					"aria-label": t.value.playground.database.editorLabel,
				}),
				history(),
				keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
				editorTheme,
				lintGutter(),
				linter(() => currentDiagnostics(), { delay: 0 }),
				highlightCompartment.of(
					shikiHighlightExtension(highlighter, "yaml", currentTheme()),
				),
				EditorView.updateListener.of((update) => {
					if (update.docChanged) {
						emit("change", update.state.doc.toString());
					}
				}),
			],
		}),
		parent: editorContainer.value,
	});
});

watch(isDark, () => {
	if (!view || !highlighter) return;
	view.dispatch({
		effects: highlightCompartment.reconfigure(
			shikiHighlightExtension(highlighter, "yaml", currentTheme()),
		),
	});
});

watch(
	() => props.source,
	(next) => {
		if (!view || next === null) return;
		if (view.state.doc.toString() === next) return;
		view.dispatch({
			changes: { from: 0, to: view.state.doc.length, insert: next },
		});
	},
);

watch(
	() => [props.error, props.errorOffset],
	() => {
		if (view) forceLinting(view);
	},
);

onUnmounted(() => {
	view?.destroy();
	view = undefined;
});
</script>

<template>
  <div class="gram-database">
    <div class="database-header">
      <p class="studio-section-note database-notice">
        <svg class="note-icon" xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        <span>
          {{ t.playground.database.project }}
          <a :href="t.playground.database.docHref">{{ t.playground.database.docLink }}</a>
        </span>
      </p>
      <button
        v-if="dirty"
        type="button"
        class="database-reset"
        @click="emit('reset')"
      >
        {{ t.playground.database.reset }}
      </button>
    </div>
    <p v-if="error" class="database-error" role="alert">
      <strong>{{ t.playground.database.parseError }}</strong> {{ error }}
    </p>
    <div ref="editorContainer" class="database-editor-container"></div>
  </div>
</template>

<style scoped src="./optionsFields.css"></style>

<style scoped>
.gram-database {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  background-color: var(--gram-code-bg);
}

.database-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px 8px;
  background-color: var(--sl-color-bg);
  border-bottom: 1px solid var(--sl-color-hairline);
}

.database-notice {
  margin: 0;
}

.database-notice a {
  color: var(--sl-color-text-accent);
}

.database-reset {
  flex-shrink: 0;
  padding: 3px 9px;
  font-size: 12px;
  font-weight: 500;
  color: var(--sl-color-text);
  background: var(--sl-color-bg-nav);
  border: 1px solid var(--sl-color-hairline);
  border-radius: 0;
  cursor: pointer;
}

.database-reset:hover {
  border-color: var(--sl-color-text-accent);
  color: var(--sl-color-text-accent);
}

.database-error {
  margin: 0;
  padding: 8px 16px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--sl-color-red-high, #b91c1c);
  background: color-mix(in srgb, var(--sl-color-red, #ef4444) 10%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--sl-color-red, #ef4444) 30%, transparent);
}

.database-editor-container {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
</style>
