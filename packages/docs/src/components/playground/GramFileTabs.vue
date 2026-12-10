<script setup lang="ts">
import {
	computed,
	ref,
	nextTick,
	watch,
	onMounted,
	onBeforeUnmount,
} from "vue";
import { useI18n } from "./useI18n";

const props = defineProps<{
	files: string[]; // ordered virtual paths, entry first
	activeFile: string;
	entryFile: string;
	errorFiles: Set<string>;
	editorPanelId?: string;
	// A tab after the files that is not one of them: shown, never renamed or
	// removed (the example database).
	pinnedTab?: string;
	pinnedTabLabel?: string;
}>();

const emit = defineEmits<{
	select: [path: string];
	add: [];
	rename: [oldPath: string, newPath: string];
	remove: [path: string];
	doneRename: [];
}>();

// biome-ignore lint/correctness/noUnusedVariables: t is used in the <template> block below, which Biome's Vue support doesn't see.
const { t } = useI18n();

function label(path: string): string {
	return path.startsWith("/") ? path.slice(1) : path;
}

// biome-ignore lint/correctness/noUnusedVariables: tabId is used in the <template> block below, which Biome's Vue support doesn't see.
function tabId(path: string): string {
	return `file-tab-${path.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

// Every tab, in order, for the arrow keys: the files, then the pinned tab.
const allTabs = computed(() =>
	props.pinnedTab ? [...props.files, props.pinnedTab] : props.files,
);

const renamingPath = ref<string | null>(null);
const renameValue = ref("");
const renameInput = ref<HTMLInputElement | null>(null);
const tabRefs = ref<Map<string, HTMLElement>>(new Map());
const tabsListRef = ref<HTMLElement | null>(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);
let resizeObserver: ResizeObserver | null = null;

function updateScrollFade() {
	const el = tabsListRef.value;
	if (!el) return;
	const { scrollLeft, scrollWidth, clientWidth } = el;
	canScrollLeft.value = scrollLeft > 1;
	canScrollRight.value = scrollLeft + clientWidth < scrollWidth - 1;
}

// biome-ignore lint/correctness/noUnusedVariables: onTabsWheel is used in the <template> block below, which Biome's Vue support doesn't see.
function onTabsWheel(e: WheelEvent) {
	const el = tabsListRef.value;
	if (!el || el.scrollWidth <= el.clientWidth) return;
	if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
		e.preventDefault();
		el.scrollLeft += e.deltaY;
	}
}

watch(
	() => props.activeFile,
	(active) => {
		nextTick(() => {
			tabRefs.value
				.get(active)
				?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
			updateScrollFade();
		});
	},
);

watch(allTabs, () => {
	nextTick(updateScrollFade);
});

onMounted(() => {
	updateScrollFade();
	if (tabsListRef.value && typeof ResizeObserver !== "undefined") {
		resizeObserver = new ResizeObserver(updateScrollFade);
		resizeObserver.observe(tabsListRef.value);
	}
});

onBeforeUnmount(() => {
	resizeObserver?.disconnect();
});

// biome-ignore lint/correctness/noUnusedVariables: setRenameInputRef is used in the <template> block below, which Biome's Vue support doesn't see.
function setRenameInputRef(el: any) {
	if (el) {
		renameInput.value = el as HTMLInputElement;
	}
}

// biome-ignore lint/correctness/noUnusedVariables: setTabRef is used in the <template> block below, which Biome's Vue support doesn't see.
function setTabRef(path: string, el: unknown) {
	if (el) tabRefs.value.set(path, el as HTMLElement);
	else tabRefs.value.delete(path);
}

function focusAndSelectTab(path: string) {
	emit("select", path);
	nextTick(() => tabRefs.value.get(path)?.focus());
}

// biome-ignore lint/correctness/noUnusedVariables: onTabKeydown is used in the <template> block below, which Biome's Vue support doesn't see.
function onTabKeydown(e: KeyboardEvent, path: string) {
	const tabs = allTabs.value;
	const idx = tabs.indexOf(path);
	switch (e.key) {
		case "ArrowRight":
			e.preventDefault();
			focusAndSelectTab(tabs[(idx + 1) % tabs.length]);
			break;
		case "ArrowLeft":
			e.preventDefault();
			focusAndSelectTab(tabs[(idx - 1 + tabs.length) % tabs.length]);
			break;
		case "Home":
			e.preventDefault();
			focusAndSelectTab(tabs[0]);
			break;
		case "End":
			e.preventDefault();
			focusAndSelectTab(tabs[tabs.length - 1]);
			break;
		case "Enter":
		case " ":
			e.preventDefault();
			emit("select", path);
			break;
		case "F2":
			if (path === props.pinnedTab) break;
			e.preventDefault();
			startRename(path);
			break;
		case "Delete":
		case "Backspace":
			if (path !== props.entryFile && path !== props.pinnedTab) {
				e.preventDefault();
				emit("remove", path);
				nextTick(() => tabRefs.value.get(props.entryFile)?.focus());
			}
			break;
	}
}

async function startRename(path: string) {
	if (path === props.pinnedTab) return;
	renamingPath.value = path;
	renameValue.value = label(path);
	await nextTick();
	const focusAndSelect = () => {
		if (renameInput.value && renamingPath.value === path) {
			renameInput.value.focus();
			renameInput.value.select();
		}
	};
	focusAndSelect();
	setTimeout(focusAndSelect, 50);
}

// biome-ignore lint/correctness/noUnusedVariables: commitRename is used in the <template> block below, which Biome's Vue support doesn't see.
function commitRename(focusEditor = false) {
	const oldPath = renamingPath.value;
	if (!oldPath) return;
	let trimmed = renameValue.value.trim().replace(/^\/+/, "");
	renamingPath.value = null;
	if (!trimmed) {
		if (focusEditor) emit("doneRename");
		return;
	}
	if (!trimmed.endsWith(".gram") && !trimmed.includes(".")) {
		trimmed += ".gram";
	}
	const newPath = `/${trimmed}`;
	if (newPath !== oldPath) {
		emit("rename", oldPath, newPath);
	}
	if (focusEditor) {
		emit("doneRename");
	}
}

// biome-ignore lint/correctness/noUnusedVariables: cancelRename is used in the <template> block below, which Biome's Vue support doesn't see.
function cancelRename(focusEditor = false) {
	renamingPath.value = null;
	if (focusEditor) {
		emit("doneRename");
	}
}

defineExpose({
	startRename,
});
</script>

<template>
  <div class="gram-file-tabs">
    <div
      ref="tabsListRef"
      class="gram-file-tabs-list"
      :class="{ 'fade-left': canScrollLeft, 'fade-right': canScrollRight }"
      role="tablist"
      :aria-label="t.playground.tabs.openFiles"
      @scroll="updateScrollFade"
      @wheel="onTabsWheel"
    >
    <div
      v-for="path in files"
      :key="path"
      :id="tabId(path)"
      :ref="(el) => setTabRef(path, el)"
      class="file-tab"
      :class="{ active: path === activeFile, 'has-error': errorFiles.has(path) }"
      role="tab"
      :aria-selected="path === activeFile"
      :aria-label="errorFiles.has(path) ? `${label(path)} (${t.playground.tabs.hasErrors})` : label(path)"
      :aria-controls="path === activeFile ? editorPanelId : undefined"
      :aria-keyshortcuts="path === entryFile ? undefined : 'Delete'"
      :tabindex="path === activeFile ? 0 : -1"
      @click="emit('select', path)"
      @dblclick="startRename(path)"
      @keydown="onTabKeydown($event, path)"
    >
      <input
        v-if="renamingPath === path"
        :ref="setRenameInputRef"
        v-model="renameValue"
        class="rename-input"
        :aria-label="t.playground.tabs.newFileName"
        @click.stop
        @dblclick.stop
        @keydown.stop
        @keydown.enter="commitRename(true)"
        @keydown.escape="cancelRename(true)"
        @blur="commitRename(false)"
      />
      <span v-else class="file-tab-label">{{ label(path) }}</span>

      <span v-if="errorFiles.has(path)" class="file-tab-error-dot" aria-hidden="true"></span>

      <button
        v-if="path !== entryFile"
        class="file-tab-close"
        :title="t.playground.tabs.removeFile"
        @click.stop="emit('remove', path)"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="12" height="12" fill="currentColor"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
      </button>
    </div>
    <div
      v-if="pinnedTab"
      :id="tabId(pinnedTab)"
      :ref="(el) => setTabRef(pinnedTab!, el)"
      class="file-tab file-tab-pinned"
      :class="{ active: pinnedTab === activeFile }"
      role="tab"
      :aria-selected="pinnedTab === activeFile"
      :aria-label="pinnedTabLabel ? `${pinnedTab} (${pinnedTabLabel})` : pinnedTab"
      :aria-controls="pinnedTab === activeFile ? editorPanelId : undefined"
      :tabindex="pinnedTab === activeFile ? 0 : -1"
      :title="pinnedTabLabel"
      @click="emit('select', pinnedTab!)"
      @keydown="onTabKeydown($event, pinnedTab!)"
    >
      <svg class="file-tab-db" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M128,24C74.17,24,32,48.6,32,80v96c0,31.4,42.17,56,96,56s96-24.6,96-56V80C224,48.6,181.83,24,128,24Zm80,104c0,9.62-7.88,19.43-21.61,26.92C170.93,163.35,150.19,168,128,168s-42.93-4.65-58.39-13.08C55.88,147.43,48,137.62,48,128V111.36c17.06,15,46.23,24.64,80,24.64s62.94-9.68,80-24.64ZM69.61,53.08C85.07,44.65,105.81,40,128,40s42.93,4.65,58.39,13.08C200.12,60.57,208,70.38,208,80s-7.88,19.43-21.61,26.92C170.93,115.35,150.19,120,128,120s-42.93-4.65-58.39-13.08C55.88,99.43,48,89.62,48,80S55.88,60.57,69.61,53.08ZM186.39,202.92C170.93,211.35,150.19,216,128,216s-42.93-4.65-58.39-13.08C55.88,195.43,48,185.62,48,176V159.36c17.06,15,46.23,24.64,80,24.64s62.94-9.68,80-24.64V176C208,185.62,200.12,195.43,186.39,202.92Z"></path></svg>
      <span class="file-tab-label">{{ pinnedTab }}</span>
      <span v-if="errorFiles.has(pinnedTab)" class="file-tab-error-dot" aria-hidden="true"></span>
    </div>
    </div>

    <button class="file-tab-add" :title="t.playground.tabs.addFile" :aria-label="t.playground.tabs.addFile" @click="emit('add')">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="14" height="14" fill="currentColor"><path d="M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z"></path></svg>
    </button>
  </div>
</template>

<style scoped>
.gram-file-tabs {
  display: flex;
  align-items: stretch;
  background-color: var(--sl-color-gray-7);
  border-bottom: 1px solid var(--sl-color-border);
  flex-shrink: 0;
  min-width: 0;
}

.gram-file-tabs-list {
  display: flex;
  align-items: stretch;
  overflow-x: auto;
  min-width: 0;
  scrollbar-width: none;
}

.gram-file-tabs-list::-webkit-scrollbar {
  display: none;
}

.gram-file-tabs-list.fade-left {
  mask-image: linear-gradient(to right, transparent, black 20px);
}

.gram-file-tabs-list.fade-right {
  mask-image: linear-gradient(to left, transparent, black 20px);
}

.gram-file-tabs-list.fade-left.fade-right {
  mask-image: linear-gradient(
    to right,
    transparent,
    black 20px,
    black calc(100% - 20px),
    transparent
  );
}

.file-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  height: 42px;
  flex-shrink: 0;
  font-size: 12px;
  font-family: var(--sl-font-mono);
  font-variant-ligatures: none;
  color: var(--sl-color-gray-3);
  border-right: 1px solid var(--sl-color-border);
  cursor: pointer;
  white-space: nowrap;
  position: relative;
}

.file-tab:hover {
  color: var(--sl-color-text);
  background-color: var(--sl-color-bg-sidebar);
}

.file-tab.active {
  color: var(--sl-color-text);
  background-color: var(--sl-color-bg);
  /* accent-high: plain accent is only 2.33:1 on white, under the 3:1
     non-text minimum for a state indicator in light mode. */
  box-shadow: inset 0 -2px 0 var(--sl-color-accent);
}

.file-tab.has-error .file-tab-label {
  color: var(--sl-color-red-high);
}

.file-tab-error-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: var(--sl-color-red);
  flex-shrink: 0;
}

.file-tab-pinned {
  font-style: italic;
}

.file-tab-db {
  flex-shrink: 0;
  opacity: 0.7;
}

.rename-input {
  font: inherit;
  color: inherit;
  background-color: var(--sl-color-bg);
  border: 1px solid var(--sl-color-accent-high);
  border-radius: 3px;
  padding: 1px 4px;
  width: 16ch;
  max-width: 24ch;
}

.file-tab-close {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2px;
  border-radius: 3px;
  color: inherit;
  background: transparent;
  border: none;
  cursor: pointer;
}

.file-tab-close:hover {
  background-color: var(--sl-color-gray-6);
  color: var(--sl-color-text);
}

.file-tab-add {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  color: var(--sl-color-gray-3);
  background: transparent;
  border: none;
  border-right: 1px solid var(--sl-color-border);
  cursor: pointer;
  flex-shrink: 0;
}

.file-tab-add:hover {
  color: var(--sl-color-text);
  background-color: var(--sl-color-bg-sidebar);
}
</style>
