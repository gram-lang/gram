<script setup lang="ts">
import {
	ref,
	watch,
	onMounted,
	shallowRef,
	onUnmounted,
	computed,
	provide,
	nextTick,
} from "vue";
import GramDatabase from "./GramDatabase.vue";
import GramEditor from "./GramEditor.vue";
import GramFileTabs from "./GramFileTabs.vue";
import GramOptions from "./GramOptions.vue";
import { type PlanSettings, browserLocale } from "./planSettings";
import GramDrawer from "./GramDrawer.vue";
import GramWarnings from "./GramWarnings.vue";
import GramOutput from "./GramOutput.vue";
import GramSelect from "./GramSelect.vue";
import { type MiseEnPlaceMode, type RestChoice } from "@gram-lang/kitchen";
import {
	type Availability,
	type TimeRange,
	type Weekday,
	WEEKDAYS,
} from "@gram-lang/scheduler";
import type { IngredientData } from "@gram-lang/analyzer";
import { loadModuleGraph } from "@gram-lang/modules";
import {
	type PlaygroundDiagnostic,
	parseErrorToDiagnostic,
	scaleErrorToDiagnostic,
	pipelineErrorToDiagnostic,
	enrichWarning,
	sortDiagnostics,
} from "./diagnostics";
import { runPlaygroundPipeline } from "./pipeline";
import {
	type Format,
	type ServeSuggestions,
	type ViewSettings,
	VIEW_SETTINGS,
	prepareViews,
	recipeSettingsToAnalyzerOptions,
	suggestServeTimes,
} from "@gram-lang/renderer";
import {
	INITIAL_INSPECTOR_ID,
	INITIAL_OUTPUT_ID,
	TIMED_VIEW_ID,
	formatFor,
	isTimedView,
	outputById,
	inspectorOptions,
	paneOf,
	renderOutput,
	screenFormatsOf,
	viewTabs,
} from "./outputs";
import "@gram-lang/renderer/gram.css";
import { DATABASE_TAB, EXAMPLE_DATABASE } from "./db";
import { parseDatabaseYaml } from "./database";
import {
	isBakersModified,
	isDisplayModified,
	isPhysicsModified,
} from "./optionSections";
import {
	OPTION_SETTING_KEYS,
	type PlaygroundOptions,
	defaultOptions,
	loadOptions,
	loadSetting,
	saveSetting,
} from "./settingsStorage";
import {
	type DatabasePatch,
	type DecodedV1State,
	LONG_URL_THRESHOLD_BYTES,
	applyDatabasePatch,
	applyDatabasePatchToYaml,
	buildExampleShareHash,
	createShortShare,
	decodeShareHash,
	encodeShareHash,
	fetchDemoShare,
	fetchShortShare,
} from "./shareState";
import { markSettingsHintSeen, shouldShowSettingsHint } from "./settingsHint";
import { DEFAULT_ENTRY_URI, createPlaygroundHost } from "./vfsHost";
import { getDictionary } from "@gram-lang/i18n";
import { trackEvent, debounce } from "../../lib/umami";
const props = defineProps<{ lang: "en" | "fr"; subtitle?: string }>();

// updateGram() re-runs on every keystroke; debounce so we track one compile
// event per pause in typing instead of flooding Umami.
const trackPlaygroundRun = debounce(
	(success: boolean, codeLength: number, extra?: Record<string, unknown>) => {
		trackEvent("playground-run", {
			success,
			code_length: codeLength,
			...extra,
		});
	},
	1000,
);
const trackPlaygroundWarnings = debounce((codes: string[]) => {
	if (codes.length === 0) return;
	trackEvent("playground-warning", { codes: [...new Set(codes)].join(",") });
}, 1000);
const currentLang = computed(() => props.lang);
provide("lang", currentLang);

const isDark = ref(
	typeof document !== "undefined" &&
		document.documentElement.dataset.theme === "dark",
);
provide("isDark", isDark);
let themeObserver: MutationObserver | undefined;
onMounted(() => {
	themeObserver = new MutationObserver(() => {
		isDark.value = document.documentElement.dataset.theme === "dark";
	});
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-theme"],
	});
});
onUnmounted(() => {
	themeObserver?.disconnect();
});

const t = computed(() => getDictionary(currentLang.value));

const entryFile = ref<string>(DEFAULT_ENTRY_URI);
const files = ref<Map<string, string>>(new Map([[DEFAULT_ENTRY_URI, ""]]));
const activeFile = ref<string>(DEFAULT_ENTRY_URI);

const EDITOR_PANEL_ID = "editor-panel";
function tabId(path: string): string {
	return `file-tab-${path.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}
// The `ingredients.yaml` tab stands in front of the editor without becoming
// the active file: the preview keeps showing the recipe it showed.
const databaseOpen = ref(false);
const selectedTab = computed(() =>
	databaseOpen.value ? DATABASE_TAB : activeFile.value,
);
const activeTabId = computed(() => tabId(selectedTab.value));

const mobileTab = ref<"editor" | "preview">("editor");

const diagnostics = ref<PlaygroundDiagnostic[]>([]);
const isConsoleCollapsed = ref(false);
// Includes non-blocking `severity: "error"` diagnostics (e.g. a scale-target
// resolution failure) alongside truly blocking ones: the recipe still fails
// to produce what the user asked for, so the status badge and error panel
// should read as an error, not be undersold as a "Warnings" state.
const blockingDiagnostics = computed(() =>
	diagnostics.value.filter((d) => d.blocking || d.severity === "error"),
);
const hasBlocking = computed(() => blockingDiagnostics.value.length > 0);

const errorFiles = computed(() => {
	const set = new Set(
		diagnostics.value
			// A scale-target error taints the current file's `uri` even though the
			// `.gram` source itself is valid — it's a scale-configuration problem,
			// not a parse/compile error, so it shouldn't paint the tab's red dot.
			.filter((d) => d.severity === "error" && d.source !== "scale" && d.uri)
			.map((d) => d.uri!),
	);
	if (databaseError.value) set.add(DATABASE_TAB);
	return set;
});

// The output shown (an id of the renderer's `outputs`: a view or an
// inspector) and, for a view, its format. A format the new output does not
// have falls back on its first.
const outputId = ref(INITIAL_OUTPUT_ID);
const format = ref<Format>("html");
const currentOutput = computed(() => outputById(outputId.value));
const formatOptions = computed(() =>
	screenFormatsOf(currentOutput.value).map((value) => ({
		value,
		label: t.value.renderer.formats[value] ?? value,
	})),
);
const pane = computed(() => paneOf(currentOutput.value, format.value));
// The inspector the "Inspect" tab opens: the last one shown, the tree first.
const lastInspectorId = ref(INITIAL_INSPECTOR_ID);
watch(outputId, () => {
	format.value = formatFor(currentOutput.value, format.value);
	if (currentOutput.value?.kind === "inspector") {
		lastInspectorId.value = outputId.value;
	}
});
// Which complete timeline the views follow: where the mise en place goes, and
// how long a rest written as a range lasts. Reading choices, shared by the
// preview, the run sheet and the Markdown views, and remembered in the browser
// (`settingsStorage.ts`, from the renderer's setting descriptors).
// Suppresses localStorage writes and analytics while hydrating state from a
// shared URL hash, so opening someone else's link never overwrites the
// visitor's saved preferences.
let suppressLocalPersist = false;

const schedule = ref<MiseEnPlaceMode>(loadSetting("miseEnPlace"));

watch(schedule, (value) => {
	if (suppressLocalPersist) return;
	saveSetting("miseEnPlace", value);
	trackEvent("playground-change-schedule", { schedule: value });
});

const rests = ref<RestChoice>(loadSetting("rests"));

watch(rests, (value) => {
	if (suppressLocalPersist) return;
	saveSetting("rests", value);
	trackEvent("playground-change-rests", { rests: value });
});

// The plan: when it is served and when the cook is available. Setting a serving
// time puts the run sheet on the calendar (dates, margins, rests stretched to
// your availability); clearing it goes back to the days before the service.
// The time zone and the hours are remembered in the browser; the serving time
// is not: it belongs to this visit, and a plan silently laid out on a serving
// time already past would mislead.
const PLAN_STORAGE_KEY = "gram-playground-plan";

function defaultTimeZone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	} catch {
		return "UTC";
	}
}

function loadPlan(): PlanSettings {
	const fallback: PlanSettings = {
		serveAt: "",
		timeZone: defaultTimeZone(),
		from: "08:00",
		to: "22:00",
		customWeekdays: false,
		weekdays: undefined,
	};
	try {
		const saved = JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY) ?? "null");
		if (saved && typeof saved === "object") {
			const text = (v: unknown, d: string) => (typeof v === "string" ? v : d);
			const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
			return {
				serveAt: fallback.serveAt,
				timeZone: text(saved.timeZone, fallback.timeZone),
				from: text(saved.from, fallback.from),
				to: text(saved.to, fallback.to),
				customWeekdays: bool(saved.customWeekdays, false),
				weekdays:
					saved.weekdays && typeof saved.weekdays === "object"
						? saved.weekdays
						: undefined,
			};
		}
	} catch {
		// Storage can be blocked or hold something else: start from the defaults.
	}
	return fallback;
}

const plan = ref<PlanSettings>(loadPlan());
const planError = ref("");

const serveSuggestions = shallowRef<ServeSuggestions | null>(null);

watch(
	plan,
	(value) => {
		if (suppressLocalPersist) return;
		try {
			const { serveAt: _serveAt, ...kept } = value;
			localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(kept));
		} catch {
			// Nothing to do: the plan just won't survive a reload.
		}
		trackEvent("playground-change-plan", { served: value.serveAt !== "" });
	},
	{ deep: true },
);

function clearPlan() {
	plan.value = {
		...plan.value,
		serveAt: "",
		customWeekdays: false,
		weekdays: undefined,
	};
}

// The one-time hint pointing at the Settings button. Read on mount, not
// during setup, so the server render and the first client render agree.
const isSettingsHintVisible = ref(false);

function dismissSettingsHint() {
	if (!isSettingsHintVisible.value) return;
	isSettingsHintVisible.value = false;
	markSettingsHintSeen();
}

// Studio Drawer state
const isDrawerOpen = ref(false);
const drawerInitialSection = ref<string | undefined>(undefined);
const isWideScreen = ref(false);
let wideMql: MediaQueryList | undefined;

function handleWideMqlChange(e: MediaQueryListEvent | MediaQueryList) {
	isWideScreen.value = e.matches;
}

function toggleStudio(section?: string) {
	if (
		isDrawerOpen.value &&
		(!section || drawerInitialSection.value === section)
	) {
		closeStudio();
	} else {
		openStudio(section);
	}
}

function openStudio(section?: string) {
	drawerInitialSection.value = section;
	isDrawerOpen.value = true;
	dismissSettingsHint();
	trackEvent("playground-open-studio", { section: section || "all" });
}

function closeStudio() {
	isDrawerOpen.value = false;
}

/**
 * From the note of the "Schedule & Service" settings: the run sheet, where
 * they show. Beside a docked studio it is already in sight; over a narrow
 * screen, the studio closes so the plan can be seen.
 */
function showRunSheet() {
	outputId.value = TIMED_VIEW_ID;
	if (!isWideScreen.value) {
		isDrawerOpen.value = false;
		mobileTab.value = "preview";
	}
	trackEvent("playground-show-run-sheet", { from: "schedule-note" });
}

const activeModifiersCount = computed(() => {
	let count = 0;
	if (
		plan.value.serveAt !== "" ||
		plan.value.customWeekdays ||
		schedule.value !== VIEW_SETTINGS.miseEnPlace.default ||
		rests.value !== VIEW_SETTINGS.rests.default
	) {
		count++;
	}
	if (scaleFactorString.value !== "100" || scaleTargetId.value !== null) {
		count++;
	}
	// One per section, as its own dot says it (`optionSections.ts`).
	if (isBakersModified(options.value)) {
		count++;
	}
	if (isDisplayModified(options.value)) {
		count++;
	}
	if (isPhysicsModified(options.value)) {
		count++;
	}
	if (stockedUris.value.size > 0) {
		count++;
	}
	return count;
});

function resetAllStudioOptions() {
	schedule.value = VIEW_SETTINGS.miseEnPlace.default;
	rests.value = VIEW_SETTINGS.rests.default;
	clearPlan();
	scaleFactorString.value = "100";
	clearTarget();
	options.value = defaultOptions();
	stockedUris.value = new Set();
	trackEvent("playground-reset-studio-options");
}

// The studio's options: every setting of the renderer's descriptors, on its
// default the first time and remembered in the browser afterwards (the baker's
// reference excepted: it belongs to the recipe at hand).
const options = ref<PlaygroundOptions>(loadOptions());
let lastSavedOptions: PlaygroundOptions = { ...options.value };

watch(
	options,
	(value) => {
		if (suppressLocalPersist) {
			lastSavedOptions = { ...value };
			return;
		}
		for (const key of OPTION_SETTING_KEYS) {
			if (value[key] !== lastSavedOptions[key]) {
				saveSetting(key, value[key] as never);
			}
		}
		lastSavedOptions = { ...value };
	},
	{ deep: true },
);

// URIs (already resolved, matching `ModuleHost.resolve()`'s own output —
// same shape `composeRecipe`'s `stock` option expects) the user has flagged
// as "already on hand" via the Options panel's Stock section — mirrors the
// CLI's `--stock` flag for the playground's own preview.
const stockedUris = ref<Set<string>>(new Set());
// Every distinct import edge seen anywhere in the last-loaded graph
// (deduped by target uri), so GramOptions has something to render
// checkboxes for — rebuilt on every `updateGram()` run since the set of
// available imports can change as the user edits.
const availableImports = ref<
	{ uri: string; specifier: string; binding: string }[]
>([]);

function toggleStock(uri: string) {
	const next = new Set(stockedUris.value);
	const stocked = !next.has(uri);
	if (stocked) next.add(uri);
	else next.delete(uri);
	stockedUris.value = next;
	trackEvent("playground-toggle-stock", { stocked });
}

const scaleFactorString = ref("100");
const scaleTargetId = ref<string | null>(null);
const scaleTargetQty = ref<number | null>(null);
const scaleTargetUnit = ref("");

// The views in tabs, the inspectors behind one "Inspect" tab.
const tabs = computed(() => viewTabs(t.value));
const inspectorMenu = computed(() => inspectorOptions(t.value));

const editorRef = ref<InstanceType<typeof GramEditor> | null>(null);
const fileTabsRef = ref<InstanceType<typeof GramFileTabs> | null>(null);

// Output State
// What the output pane shows: HTML, text to highlight, or the JSON tree, as
// `pane` says. `null` when the recipe has nothing for the view.
const outputContent = ref<string | null>("");
const jsonData = shallowRef<any>({});

const fullDatabase =
	shallowRef<Record<string, IngredientData>>(EXAMPLE_DATABASE);
const defaultDatabaseSource = ref<string | null>(null);
const databaseSource = ref<string | null>(null);
const pendingDatabasePatch = ref<DatabasePatch | null>(null);
const databaseDirty = ref(false);
const databaseError = ref<string | null>(null);
const databaseErrorOffset = ref<number | null>(null);
const databaseMounted = ref(false);
let databaseParseTimer: ReturnType<typeof setTimeout> | null = null;

watch(databaseOpen, async (open) => {
	if (!open) return;
	if (pendingDatabasePatch.value && databaseSource.value === null) {
		const patch = pendingDatabasePatch.value;
		if (defaultDatabaseSource.value === null) {
			defaultDatabaseSource.value = (
				await import("./ingredients.yaml?raw")
			).default;
		}
		databaseSource.value = await applyDatabasePatchToYaml(
			defaultDatabaseSource.value,
			patch,
		);
		pendingDatabasePatch.value = null;
	}
	databaseMounted.value = true;
});

function handleDatabaseLoaded(raw: string) {
	defaultDatabaseSource.value = raw;
	if (databaseSource.value === null) {
		databaseSource.value = raw;
	}
}

function handleDatabaseChange(raw: string) {
	invalidateShareState();
	pendingDatabasePatch.value = null;
	databaseSource.value = raw;
	databaseDirty.value =
		defaultDatabaseSource.value === null || raw !== defaultDatabaseSource.value;
	if (databaseParseTimer !== null) clearTimeout(databaseParseTimer);
	databaseParseTimer = setTimeout(async () => {
		const parsed = await parseDatabaseYaml(
			raw,
			t.value.playground.database.expectedObject,
		);
		if (!parsed.ok) {
			databaseError.value = parsed.error;
			databaseErrorOffset.value = parsed.offset ?? null;
			return;
		}
		fullDatabase.value = parsed.database;
		databaseError.value = null;
		databaseErrorOffset.value = null;
		updateGram();
	}, 180);
}

async function handleDatabaseReset() {
	invalidateShareState();
	if (databaseParseTimer !== null) clearTimeout(databaseParseTimer);
	if (defaultDatabaseSource.value === null) {
		defaultDatabaseSource.value = (
			await import("./ingredients.yaml?raw")
		).default;
	}
	pendingDatabasePatch.value = null;
	databaseSource.value = defaultDatabaseSource.value;
	databaseDirty.value = false;
	databaseError.value = null;
	databaseErrorOffset.value = null;
	fullDatabase.value = EXAMPLE_DATABASE;
	updateGram();
}

// Share state feedback
const shareCopied = ref(false);
const shareCopyFailed = ref(false);
const isSharing = ref(false);
const sharePopoverOpen = ref(false);
const shareUrl = ref("");
const shareLongUrlWarning = ref("");
const shareAnchorRef = ref<HTMLElement | null>(null);
const shareUrlInputRef = ref<HTMLInputElement | null>(null);
const shareNotice = ref<{ text: string; kind: "info" | "warning" } | null>(
	null,
);
let shareCopiedTimer: ReturnType<typeof setTimeout> | null = null;
// Stays true during initial URL hydration so loading a shared recipe keeps its
// hash in the address bar until the user actually edits or switches recipes.
let suppressShareReset = true;
const loadedExampleFiles = shallowRef<Map<string, string> | null>(null);

function showShareNotice(text: string, kind: "info" | "warning" = "info") {
	shareNotice.value = { text, kind };
}

function dismissShareNotice() {
	shareNotice.value = null;
}

function closeSharePopover() {
	sharePopoverOpen.value = false;
}

function invalidateShareState() {
	if (suppressShareReset) return;
	if (sharePopoverOpen.value) {
		sharePopoverOpen.value = false;
	}
	if (
		typeof window !== "undefined" &&
		/^#(s|v1|example)=/.test(window.location.hash)
	) {
		window.history.replaceState(
			null,
			"",
			window.location.pathname + window.location.search,
		);
	}
}

function handleShareDocumentPointerDown(e: MouseEvent) {
	if (!sharePopoverOpen.value) return;
	const target = e.target as Node | null;
	if (target && shareAnchorRef.value?.contains(target)) return;
	sharePopoverOpen.value = false;
}

function handleShareDocumentKeydown(e: KeyboardEvent) {
	if (e.key === "Escape" && sharePopoverOpen.value) {
		sharePopoverOpen.value = false;
	}
}

watch(sharePopoverOpen, (open) => {
	if (typeof document === "undefined") return;
	if (open) {
		document.addEventListener("mousedown", handleShareDocumentPointerDown);
		document.addEventListener("keydown", handleShareDocumentKeydown);
	} else {
		document.removeEventListener("mousedown", handleShareDocumentPointerDown);
		document.removeEventListener("keydown", handleShareDocumentKeydown);
	}
});

async function copyTextToClipboard(text: string): Promise<boolean> {
	if (!navigator.clipboard?.writeText) return false;
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		return false;
	}
}

function markShareCopied() {
	shareCopyFailed.value = false;
	shareCopied.value = true;
	if (shareCopiedTimer !== null) clearTimeout(shareCopiedTimer);
	shareCopiedTimer = setTimeout(() => {
		shareCopied.value = false;
	}, 2500);
}

async function copyShareUrl() {
	if (!shareUrl.value) return;
	const ok = await copyTextToClipboard(shareUrl.value);
	if (ok) {
		markShareCopied();
	} else {
		shareCopyFailed.value = true;
		shareUrlInputRef.value?.focus();
		shareUrlInputRef.value?.select();
	}
}

function selectShareUrl(e: Event) {
	const input = e.target as HTMLInputElement | null;
	input?.select();
}

async function handleShare() {
	if (isSharing.value) return;
	if (sharePopoverOpen.value) {
		sharePopoverOpen.value = false;
		return;
	}
	isSharing.value = true;
	try {
		const shareState = {
			files: files.value,
			entryFile: entryFile.value,
			activeFile: activeFile.value,
			outputId: outputId.value,
			format: format.value,
			scale: {
				factorString: scaleFactorString.value,
				targetId: scaleTargetId.value,
				targetQty: scaleTargetQty.value,
				targetUnit: scaleTargetUnit.value,
			},
			stockedUris: stockedUris.value,
			plan: plan.value,
			options: options.value,
			schedule: schedule.value,
			rests: rests.value,
			databaseDirty: databaseDirty.value,
			database: fullDatabase.value,
			databaseSource: databaseSource.value,
			databaseError: databaseError.value,
		};
		const shareOpts = {
			baseDatabase: EXAMPLE_DATABASE,
			localTimeZone: defaultTimeZone(),
		};

		let hash = buildExampleShareHash(
			selectedExample.value,
			shareState,
			loadedExampleFiles.value,
			shareOpts,
		);
		let shareMode: "example" | "short" | "inline" = "example";

		if (!hash) {
			const v1Hash = await encodeShareHash(shareState, shareOpts);
			const shortId = await createShortShare(v1Hash.slice("#v1=".length));
			if (shortId) {
				hash = `#s=${shortId}`;
				shareMode = "short";
			} else {
				hash = v1Hash;
				shareMode = "inline";
			}
		}

		const url = new URL(window.location.href);
		url.hash = hash;
		const fullUrl = url.toString();
		window.history.replaceState(null, "", hash);
		shareUrl.value = fullUrl;
		shareNotice.value = null;

		const copied = await copyTextToClipboard(fullUrl);
		const byteLength = new TextEncoder().encode(fullUrl).byteLength;
		shareLongUrlWarning.value =
			byteLength > LONG_URL_THRESHOLD_BYTES
				? t.value.playground.share.longUrlNotice.replace(
						"{size}",
						(byteLength / 1024).toFixed(1),
					)
				: "";

		if (copied) {
			markShareCopied();
		} else {
			shareCopied.value = false;
			shareCopyFailed.value = true;
		}

		sharePopoverOpen.value = true;
		if (!copied) {
			await nextTick();
			shareUrlInputRef.value?.focus();
			shareUrlInputRef.value?.select();
		}

		trackEvent("playground-share", {
			mode: shareMode,
			length: byteLength,
			multi_file: files.value.size > 1,
			has_db: databaseDirty.value,
		});
	} catch {
		showShareNotice(t.value.playground.share.copyError, "warning");
	} finally {
		isSharing.value = false;
	}
}

async function applySharedState(state: DecodedV1State) {
	// Restore database before running updateGram() so mass conversion and
	// nutrition take effect on the very first render, even if the user never
	// opens the ingredients.yaml tab.
	if (state.database.kind === "raw") {
		pendingDatabasePatch.value = null;
		databaseSource.value = state.database.source;
		databaseDirty.value = true;
		const parsed = await parseDatabaseYaml(
			state.database.source,
			t.value.playground.database.expectedObject,
		);
		if (parsed.ok) {
			fullDatabase.value = parsed.database;
			databaseError.value = null;
			databaseErrorOffset.value = null;
		} else {
			fullDatabase.value = EXAMPLE_DATABASE;
			databaseError.value = parsed.error;
			databaseErrorOffset.value = parsed.offset ?? null;
		}
	} else if (state.database.kind === "patch") {
		pendingDatabasePatch.value = state.database.patch;
		databaseSource.value = null;
		databaseDirty.value = true;
		databaseError.value = null;
		databaseErrorOffset.value = null;
		fullDatabase.value = applyDatabasePatch(
			EXAMPLE_DATABASE,
			state.database.patch,
		);
	} else {
		pendingDatabasePatch.value = null;
		databaseDirty.value = false;
		databaseError.value = null;
		databaseErrorOffset.value = null;
		fullDatabase.value = EXAMPLE_DATABASE;
		databaseSource.value = defaultDatabaseSource.value;
	}

	suppressLocalPersist = true;
	selectedExample.value = "";
	loadedExampleFiles.value = null;
	entryFile.value = state.entryFile;
	activeFile.value = state.activeFile;
	files.value = new Map(state.files);
	outputId.value = state.outputId;
	format.value = state.format;
	scaleTargetId.value = state.scale.targetId;
	scaleTargetQty.value = state.scale.targetQty;
	scaleTargetUnit.value = state.scale.targetUnit;
	scaleFactorString.value = state.scale.factorString;
	stockedUris.value = new Set(state.stockedUris);
	options.value = { ...state.options };
	schedule.value = state.schedule;
	rests.value = state.rests;
	if (state.plan !== null) {
		plan.value = {
			serveAt: state.plan.serveAt,
			timeZone: state.plan.timeZone ?? defaultTimeZone(),
			from: state.plan.from,
			to: state.plan.to,
			customWeekdays: state.plan.customWeekdays,
			weekdays: state.plan.weekdays,
		};
	} else {
		plan.value = { ...plan.value, serveAt: "" };
	}

	await nextTick();
	suppressLocalPersist = false;
	updateGram();
}

const manifestData = ref<any[]>([]);
const examples = computed(() => [
	{
		label:
			(t.value.playground.examples as any).newRecipe || "Blank (New Recipe)",
		value: "",
	},
	...manifestData.value.map((ex: any) => ({
		label: (t.value.playground.examples as any)[ex.id] || ex.title,
		value: ex.id,
	})),
]);
const selectedExample = ref("");

onMounted(async () => {
	isSettingsHintVisible.value = shouldShowSettingsHint();

	// Track viewport width for docked (>= 1200px) vs overlay drawer (< 1200px)
	if (typeof window !== "undefined" && window.matchMedia) {
		wideMql = window.matchMedia("(min-width: 1200px)");
		isWideScreen.value = wideMql.matches;
		wideMql.addEventListener("change", handleWideMqlChange);
	}

	// Fetch examples manifest in parallel with decoding the URL hash so the
	// dropdown always populates while a shared link takes priority over the
	// default example.
	const manifestName =
		currentLang.value === "fr" ? "manifest-fr.json" : "manifest.json";
	const manifestPromise = fetch(
		`${import.meta.env.BASE_URL}examples/${manifestName}`,
	)
		.then((res) => res.json())
		.then((manifest) => {
			manifestData.value = manifest;
			return manifest as any[];
		})
		.catch((err) => {
			console.error("Manifest Error:", err);
			return [] as any[];
		});

	try {
		const rawHash = typeof window !== "undefined" ? window.location.hash : "";
		const decoded = await decodeShareHash(rawHash);

		if (decoded.kind === "v1") {
			await applySharedState(decoded.state);
			void manifestPromise;
			return;
		}

		if (decoded.kind === "demo") {
			const resolved = await fetchDemoShare(decoded.id, {
				baseUrl: import.meta.env.BASE_URL,
			});
			if (resolved) {
				await applySharedState(resolved);
				void manifestPromise;
				return;
			}
			showShareNotice(t.value.playground.share.invalidLink, "warning");
		}

		if (decoded.kind === "short") {
			const remoteState = await fetchShortShare(decoded.id);
			if (remoteState) {
				await applySharedState(remoteState);
				void manifestPromise;
				return;
			}
			showShareNotice(t.value.playground.share.invalidLink, "warning");
		}

		const manifest = await manifestPromise;

		if (decoded.kind === "example") {
			const match = manifest.find((ex: any) => ex.id === decoded.id);
			if (match) {
				selectedExample.value = match.id;
				if (decoded.view) {
					outputId.value = decoded.view;
				}
				await loadExample(match.id);
				return;
			}
			showShareNotice(t.value.playground.share.invalidLink, "warning");
		} else if (decoded.kind === "invalid") {
			showShareNotice(t.value.playground.share.invalidLink, "warning");
		}

		if (manifest.length > 0 && !files.value.get(entryFile.value)) {
			const defaultId = manifest[0].id;
			selectedExample.value = defaultId;
			await loadExample(defaultId);
		} else {
			updateGram();
		}
	} finally {
		await nextTick();
		suppressShareReset = false;
	}
});

async function loadExample(id: string) {
	if (!id) {
		const blankUri = DEFAULT_ENTRY_URI;
		entryFile.value = blankUri;
		activeFile.value = blankUri;
		loadedExampleFiles.value = null;
		files.value = new Map([[blankUri, ""]]);
		await nextTick();
		fileTabsRef.value?.startRename(blankUri);
		return;
	}
	const manifestEntry = manifestData.value.find((ex: any) => ex.id === id);
	if (manifestEntry?.files?.length) {
		// Multi-file example: fetch every file under `examples/<id>/<relPath>`
		// and lay them out in the VFS at `/<relPath>`.
		const entries = await Promise.all(
			manifestEntry.files.map((relPath: string) =>
				fetch(`${import.meta.env.BASE_URL}examples/${id}/${relPath}`)
					.then((res) => res.text())
					.then((text) => [`/${relPath}`, text] as const),
			),
		);
		const entryPath = `/${manifestEntry.entry ?? manifestEntry.files[0]}`;
		entryFile.value = entryPath;
		activeFile.value = entryPath;
		loadedExampleFiles.value = new Map(entries);
		files.value = new Map(entries);
		trackEvent("playground-load-example", { example: id });
	} else {
		const text = await fetch(`${import.meta.env.BASE_URL}examples/${id}`).then(
			(res) => res.text(),
		);
		const singleUri = `/${id}`;
		entryFile.value = singleUri;
		activeFile.value = singleUri;
		loadedExampleFiles.value = new Map([[singleUri, text]]);
		files.value = new Map([[singleUri, text]]);
		trackEvent("playground-load-example", { example: id });
	}
}

// Incremented on every call, so a run that's still `await`ing when a newer
// one starts (e.g. the user kept typing) can tell it's been superseded and
// bail out without clobbering fresher state.
let runToken = 0;

async function updateGram() {
	const token = ++runToken;
	// The active tab is the compile entry point for the preview — clicking
	// an imported file shows what *that file alone* compiles to, not the
	// whole project.
	const previewEntry = activeFile.value;
	const codeLength = files.value.get(previewEntry)?.length ?? 0;
	diagnostics.value = [];
	editorRef.value?.setErrorMarker(null, "");
	// Which pipeline stage is running, so a thrown error can be attributed to it.
	// The composition, compilation and analysis run as one call
	// (`runPlaygroundPipeline`): a throw there counts as the compile stage.
	let stage: "compose" | "compile" | "render" = "compose";
	const collectedScaleDiagnostics: PlaygroundDiagnostic[] = [];
	try {
		const host = createPlaygroundHost(new Map(files.value));
		const graph = await loadModuleGraph(previewEntry, host);
		if (token !== runToken) return;

		// Every distinct import edge in the graph, wherever it occurs — a
		// `--stock`ed import can be nested arbitrarily deep (composeRecipe
		// matches `depUri` regardless of which module declares the `@use`),
		// so this scans every module's own imports, not just the entry
		// file's.
		const seenImportUris = new Set<string>();
		const nextAvailableImports: typeof availableImports.value = [];
		for (const uri of graph.order) {
			for (const { decl, uri: depUri } of graph.modules.get(uri)?.imports ??
				[]) {
				if (seenImportUris.has(depUri)) continue;
				seenImportUris.add(depUri);
				nextAvailableImports.push({
					uri: depUri,
					specifier: decl.specifier,
					binding: decl.bindings.map((b) => b.local).join(", "),
				});
			}
		}
		availableImports.value = nextAvailableImports;

		// The previewed document's own syntax error blocks the whole render —
		// `loadModuleGraph` never throws (a *different* module's own parse error
		// degrades gracefully instead, per the module-imports RFC's §C.4).
		const entryParseError = graph.diagnostics.find(
			(w) => w.code === "MODULE_PARSE_ERROR" && w.uri === previewEntry,
		);
		if (entryParseError) {
			const diag = parseErrorToDiagnostic(entryParseError, previewEntry);
			const otherDiags = graph.diagnostics
				.filter((w) => w !== entryParseError)
				.map((w) => enrichWarning(w, previewEntry));
			diagnostics.value = sortDiagnostics([diag, ...otherDiags]);

			if (activeFile.value === previewEntry) {
				editorRef.value?.setErrorMarker(
					entryParseError.loc?.start ?? 0,
					entryParseError.message,
				);
			}
			trackPlaygroundRun(false, codeLength, { error_type: "parse" });
			return;
		}

		stage = "compile";
		const run = runPlaygroundPipeline(graph, {
			db: fullDatabase.value,
			stock: stockedUris.value,
			compile: { ...options.value, scaleFactor: 1 },
			analyzer: {
				...recipeSettingsToAnalyzerOptions(options.value),
				bakersReference: options.value.bakersReference,
			},
			scale: {
				targetId: scaleTargetId.value,
				targetQty: scaleTargetQty.value,
				targetUnit: scaleTargetUnit.value,
				factorString: scaleFactorString.value,
			},
		});
		const result = run.result;
		// A target resolves to a percentage: show it in the whole-recipe field.
		if (run.factorString !== undefined) {
			scaleFactorString.value = run.factorString;
		}
		if (run.scaleError !== undefined) {
			collectedScaleDiagnostics.push(
				scaleErrorToDiagnostic(run.scaleError, previewEntry),
			);
		}

		if (token !== runToken) return;

		stage = "render";
		const enrichedWarnings = (result.warnings || []).map((w: any) =>
			enrichWarning(w, previewEntry),
		);
		diagnostics.value = sortDiagnostics([
			...collectedScaleDiagnostics,
			...enrichedWarnings,
		]);
		jsonData.value = result;
		trackPlaygroundWarnings(diagnostics.value.map((w) => w.code));

		const fileWarnings = diagnostics.value.filter(
			(w: any) => !w.uri || w.uri === activeFile.value,
		);
		const editorDiags = fileWarnings
			.filter((w: any) => w.loc && w.loc.start != null)
			.map((w: any) => {
				const severity = w.severity;
				const start = w.loc.start;
				const end = w.loc.end ?? start + 1;
				return {
					from: start,
					to: Math.max(start + 1, end),
					severity,
					message: w.message,
				};
			});
		editorRef.value?.setDiagnostics(editorDiags);

		outputContent.value = renderCurrentOutput(result, run.composedAst);
		trackPlaygroundRun(true, codeLength);
	} catch (e: any) {
		if (token !== runToken) return;
		const diag = pipelineErrorToDiagnostic(e, stage, previewEntry);
		// Merge rather than replace: a scale-target resolution failure collected
		// earlier in this same run (collectedScaleDiagnostics) must survive an
		// unrelated exception later in the pipeline — otherwise it silently
		// vanishes even though it's still true of this compile.
		diagnostics.value = sortDiagnostics([...collectedScaleDiagnostics, diag]);
		trackPlaygroundRun(false, codeLength, { error_type: stage });
	}
}

/** The view settings of the studio: the same for every view. */
function viewSettings(): ViewSettings {
	const {
		comments,
		nutritionBasis,
		bakersMathOnly,
		stepQuantities,
		clock,
		temperatureUnit,
	} = options.value;
	return {
		miseEnPlace: schedule.value,
		rests: rests.value,
		comments,
		nutritionBasis,
		bakersMathOnly,
		stepQuantities,
		clock,
		temperatureUnit,
	};
}

function buildAvailability(planSettings: PlanSettings): Availability {
	const daily = [
		{
			start: planSettings.from || "08:00",
			end: planSettings.to || "22:00",
		},
	];
	if (!planSettings.customWeekdays || !planSettings.weekdays) {
		return { daily };
	}
	const weekdays: Partial<Record<Weekday, TimeRange[]>> = {};
	for (const day of WEEKDAYS) {
		const setting = planSettings.weekdays[day];
		if (!setting) continue;
		if (!setting.enabled) {
			weekdays[day] = [];
		} else {
			weekdays[day] = [
				{
					start: setting.from || planSettings.from || "08:00",
					end: setting.to || planSettings.to || "22:00",
				},
			];
		}
	}
	return { daily, weekdays };
}

/**
 * The output shown, from the compiled recipe: a view, prepared once with the
 * settings and the plan (on the calendar when a serving time is set, in days
 * before the service otherwise), or an inspector's look at its stage. A plan
 * that can't be made (an unknown time zone, a half-typed time) is reported
 * next to the controls, not as a problem of the recipe.
 */
function renderCurrentOutput(result: any, composedAst: unknown): string | null {
	planError.value = "";
	const output = currentOutput.value;
	if (!output) return null;
	const input = prepareInput(result);
	// The plan is checked whenever there is one to check, whatever is shown,
	// so a mistake in the plan's controls is said where they are.
	const needsPlan = isTimedView(output);
	if (result?.tasks && (plan.value.serveAt || needsPlan)) {
		try {
			void input.runSheet;
		} catch (e: any) {
			planError.value = e?.message ?? String(e);
			if (needsPlan) return null;
		}
	}
	return renderOutput(
		output,
		format.value,
		input,
		{ composedAst: composedAst as never, analyzed: result, compiled: result },
		SURFACE(),
	);
}

/** What the surface tells the views: its language. */
const SURFACE = () => ({
	lang: currentLang.value,
});

/** The views' input for `result`: the settings of the studio and its plan. */
function prepareInput(result: any) {
	const { serveAt, timeZone } = plan.value;
	const locale = browserLocale();
	return prepareViews(result, viewSettings(), {
		lang: currentLang.value,
		...(locale && { locale }),
		kitchen: {
			timeZone,
			availability: buildAvailability(plan.value),
			// Without the present, a serving time too close for the rests is
			// drawn as if starting in the past were fine.
			now: new Date().toISOString(),
		},
		...(serveAt && { serveAt }),
	});
}

const canPrint = computed(
	() =>
		currentOutput.value?.kind === "renderer" &&
		currentOutput.value.formats.includes("print"),
);

/**
 * Opens the view shown in its print format, a page of its own, and asks the
 * browser to print it (or save it as PDF). Written on the click itself, so the
 * new window is not taken for a popup.
 */
function printCurrentView() {
	const output = currentOutput.value;
	const result = jsonData.value;
	if (output?.kind !== "renderer" || !result?.sections) return;
	let html: string | null;
	try {
		html = renderOutput(
			output,
			"print",
			prepareInput(result),
			{},
			{
				lang: currentLang.value,
			},
		);
	} catch (e: any) {
		planError.value = e?.message ?? String(e);
		return;
	}
	if (!html) return;
	const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
	const page = window.open(url, "_blank");
	page?.addEventListener("load", () => page.print(), { once: true });
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
	trackEvent("playground-print", { view: output.id });
}

/**
 * "When to serve?" and "Ready as early as": tried with the same engine as the
 * plan, over the next week at 12:30 and 20:00, and from now on. Only worked out
 * while the studio is open: it plans a few dozen times.
 */
function computeServeSuggestions() {
	const result = jsonData.value;
	if (!isDrawerOpen.value || !result?.tasks) {
		serveSuggestions.value = null;
		return;
	}
	try {
		const { timeZone } = plan.value;
		const locale = browserLocale();
		const views = prepareViews(
			result,
			{
				miseEnPlace: schedule.value,
				rests: rests.value,
				clock: options.value.clock,
			},
			{
				...(locale && { locale }),
				kitchen: {
					timeZone,
					availability: buildAvailability(plan.value),
					now: new Date().toISOString(),
				},
			},
		);
		serveSuggestions.value = suggestServeTimes(views, {
			lang: currentLang.value,
		});
	} catch {
		serveSuggestions.value = null;
	}
}

watch(
	[
		isDrawerOpen,
		jsonData,
		schedule,
		rests,
		() => options.value.clock,
		() => plan.value.timeZone,
		() => plan.value.from,
		() => plan.value.to,
		() => plan.value.customWeekdays,
		() => plan.value.weekdays,
	],
	computeServeSuggestions,
	{ deep: true },
);

/**
 * The portions of the recipe as written and as shown now, for the
 * "Portions & Scale" settings: the compiled recipe carries the scaled
 * portions and the factor that scaled them.
 */
const portionsNow = computed<number | null>(() => {
	const raw = jsonData.value?.meta?.portions;
	const n = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
	return Number.isFinite(n) && n > 0 ? n : null;
});
const basePortions = computed<number | null>(() => {
	const now = portionsNow.value;
	if (now === null) return null;
	const factor = jsonData.value?.scaleFactor;
	return typeof factor === "number" && factor > 0 ? now / factor : now;
});

function handleScaleApply() {
	invalidateShareState();
	trackEvent("playground-scale", { factor: scaleFactorString.value });
	updateGram();
}

function clearTarget() {
	scaleTargetId.value = null;
	scaleTargetQty.value = null;
}

// Everything a view is built from, the recipe included: a change re-runs the
// pipeline whether or not a scale target is set.
watch(
	[
		files,
		entryFile,
		options,
		outputId,
		format,
		currentLang,
		activeFile,
		stockedUris,
		schedule,
		rests,
		plan,
	],
	() => {
		invalidateShareState();
		updateGram();
	},
	{ deep: true },
);

// The scale factor is the one input a target overrides: with a target set,
// `updateGram` itself writes the factor it resolved from it, and re-running
// on that write would go around in circles. The target is applied from its
// own button (`handleScaleApply`). Clearing it is a change like any other: the
// recipe goes back to its own scale, and a scale error goes with it, even when
// the percentage did not move.
watch([scaleFactorString, scaleTargetId], () => {
	if (!scaleTargetId.value) {
		invalidateShareState();
		updateGram();
	}
});

watch(
	[outputId, format, () => options.value],
	([newView, newFormat, newOptions], [oldView, oldFormat, oldOptions]) => {
		if (newView !== oldView || newFormat !== oldFormat) {
			trackEvent("playground-change-view", {
				view: newView,
				format: newFormat,
			});
		}
		if (JSON.stringify(newOptions) !== JSON.stringify(oldOptions)) {
			trackEvent("playground-toggle-option", {
				bakersMath: newOptions.bakersMath,
				nutrition: newOptions.nutritionEstimation,
				yields: newOptions.yieldCalculation,
			});
		}
	},
	{ deep: true },
);

async function handleJump(start: number, end: number, uri?: string) {
	mobileTab.value = "editor";
	databaseOpen.value = false;
	if (uri && uri !== activeFile.value) {
		activeFile.value = uri;
		await nextTick();
	}
	editorRef.value?.jump(start, end);
}

function selectFile(path: string) {
	databaseOpen.value = path === DATABASE_TAB;
	if (!databaseOpen.value) activeFile.value = path;
}

function showDatabase() {
	mobileTab.value = "editor";
	databaseOpen.value = true;
}

let nextFileIndex = 1;

function addFile() {
	let uri = `/file-${nextFileIndex}.gram`;
	while (files.value.has(uri)) {
		nextFileIndex++;
		uri = `/file-${nextFileIndex}.gram`;
	}
	nextFileIndex++;
	const nextFiles = new Map(files.value);
	nextFiles.set(uri, "");
	files.value = nextFiles;
	activeFile.value = uri;
	databaseOpen.value = false;
}

function renameFile(oldPath: string, newPath: string) {
	if (newPath === oldPath || files.value.has(newPath)) return;
	const nextFiles = new Map<string, string>();
	for (const [key, val] of files.value.entries()) {
		nextFiles.set(key === oldPath ? newPath : key, val);
	}
	files.value = nextFiles;
	editorRef.value?.renamePath(oldPath, newPath);
	if (entryFile.value === oldPath) entryFile.value = newPath;
	if (activeFile.value === oldPath) activeFile.value = newPath;
}

function removeFile(path: string) {
	if (path === entryFile.value) return; // entry is undeletable
	const nextFiles = new Map(files.value);
	nextFiles.delete(path);
	files.value = nextFiles;
	editorRef.value?.forgetFile(path);
	// Never leave the UI pointed at a tab that no longer exists.
	if (activeFile.value === path) activeFile.value = entryFile.value;
}

function handleDoneRename() {
	editorRef.value?.focus();
}

// Split Pane Logic
const leftPanelWidth = ref(50);
const isDragging = ref(false);

function startDrag(_e: MouseEvent) {
	isDragging.value = true;
	document.addEventListener("mousemove", onDrag);
	document.addEventListener("mouseup", stopDrag);
	document.body.style.userSelect = "none";
	document.body.style.cursor = "col-resize";
}

function onDrag(e: MouseEvent) {
	if (!isDragging.value) return;
	const mainArea = document.querySelector(".workspace-main") as HTMLElement;
	if (!mainArea) return;
	const rect = mainArea.getBoundingClientRect();
	const newWidth = ((e.clientX - rect.left) / rect.width) * 100;
	leftPanelWidth.value = Math.min(Math.max(newWidth, 20), 80);
}

function stopDrag() {
	isDragging.value = false;
	document.removeEventListener("mousemove", onDrag);
	document.removeEventListener("mouseup", stopDrag);
	document.body.style.userSelect = "";
	document.body.style.cursor = "";
}

const isFullscreen = ref(false);
function toggleFullscreen() {
	isFullscreen.value = !isFullscreen.value;
	if (isFullscreen.value) {
		document.body.style.overflow = "hidden";
	} else {
		document.body.style.overflow = "";
	}
}

onUnmounted(() => {
	if (shareCopiedTimer !== null) clearTimeout(shareCopiedTimer);
	if (databaseParseTimer !== null) clearTimeout(databaseParseTimer);
	wideMql?.removeEventListener("change", handleWideMqlChange);
	document.removeEventListener("mousedown", handleShareDocumentPointerDown);
	document.removeEventListener("keydown", handleShareDocumentKeydown);
	document.removeEventListener("mousemove", onDrag);
	document.removeEventListener("mouseup", stopDrag);
	document.body.style.overflow = "";
});
</script>

<template>
  <div class="gram-playground" :class="{ 'is-fullscreen': isFullscreen }">
    <div class="playground-toolbar">
      <div class="toolbar-left">
        <div class="toolbar-title-group">
          <div class="toolbar-title-row">
            <h2>{{ t.playground.title }}</h2>
            <button
              type="button"
              class="status-badge"
              :class="[
                hasBlocking ? 'invalid' : (diagnostics.length > 0 ? 'warning' : 'valid'),
                { 'is-clickable': diagnostics.length > 0 }
              ]"
              @click="diagnostics.length > 0 && (isConsoleCollapsed = false)"
              :title="diagnostics.length > 0 ? t.playground.warnings.consoleTitle : ''"
            >
              {{ hasBlocking ? t.playground.warnings.errors : (diagnostics.length > 0 ? t.playground.statusWarnings : t.playground.statusValid) }}
            </button>
          </div>
          <p v-if="props.subtitle" class="toolbar-subtitle">{{ props.subtitle }}</p>
        </div>
      </div>
      <div class="toolbar-right">
        <div class="toolbar-item" v-if="examples.length > 0">
          <span class="toolbar-label">{{ t.playground.recipe }}</span>
          <GramSelect
            size="lg"
            v-model="selectedExample"
            :options="examples"
            :placeholder="t.playground.loadExample"
            :aria-label="t.playground.loadExample"
            @change="loadExample"
          />
        </div>
        
        <div class="toolbar-studio-anchor">
        <button
          type="button"
          class="toolbar-studio-btn"
          :class="{ 'has-hint': isSettingsHintVisible }"
          :aria-describedby="isSettingsHintVisible ? 'gram-settings-hint' : undefined"
          :aria-expanded="isDrawerOpen"
          :aria-label="t.playground.studioTitle"
          :title="t.playground.studioTitle"
          @click="toggleStudio()"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">
            <line x1="4" y1="21" x2="4" y2="14"></line>
            <line x1="4" y1="10" x2="4" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12" y2="3"></line>
            <line x1="20" y1="21" x2="20" y2="16"></line>
            <line x1="20" y1="12" x2="20" y2="3"></line>
            <line x1="1" y1="14" x2="7" y2="14"></line>
            <line x1="9" y1="8" x2="15" y2="8"></line>
            <line x1="17" y1="16" x2="23" y2="16"></line>
          </svg>
          <span class="toolbar-studio-label">{{ t.playground.settingsButton }}</span>
          <span v-if="activeModifiersCount > 0" class="active-badge">{{ activeModifiersCount }}</span>
        </button>
        <div
          v-if="isSettingsHintVisible && !isDrawerOpen"
          id="gram-settings-hint"
          class="settings-hint"
          role="status"
        >
          <p>{{ t.playground.settingsHint.text }}</p>
          <button type="button" class="settings-hint-dismiss" @click="dismissSettingsHint">
            {{ t.playground.settingsHint.dismiss }}
          </button>
        </div>
        </div>
        
        <div ref="shareAnchorRef" class="toolbar-share-anchor">
          <button
            type="button"
            class="toolbar-studio-btn toolbar-share-btn"
            :class="{ 'is-copied': shareCopied }"
            :disabled="isSharing"
            :aria-expanded="sharePopoverOpen"
            aria-controls="gram-share-popover"
            :aria-label="shareCopied ? t.playground.share.copied : t.playground.share.button"
            :title="t.playground.share.title"
            @click="handleShare"
          >
            <svg v-if="!shareCopied" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true">
              <circle cx="18" cy="5" r="3"></circle>
              <circle cx="6" cy="12" r="3"></circle>
              <circle cx="18" cy="19" r="3"></circle>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span class="toolbar-studio-label">
              {{ shareCopied ? t.playground.share.copied : t.playground.share.button }}
            </span>
          </button>
          <div
            v-if="sharePopoverOpen"
            id="gram-share-popover"
            class="share-popover"
            role="dialog"
            :aria-label="t.playground.share.popoverLabel"
          >
            <div class="share-popover-header">
              <span
                class="share-popover-status"
                :class="{ 'is-copied': shareCopied, 'is-warning': shareCopyFailed }"
              >
                <svg v-if="shareCopied" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="14" height="14" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
                {{ shareCopyFailed ? t.playground.share.copyError : (shareCopied ? t.playground.share.copied : t.playground.share.linkLabel) }}
              </span>
              <button
                type="button"
                class="share-popover-close"
                :aria-label="t.playground.share.dismiss"
                @click="closeSharePopover"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div class="share-popover-url-row">
              <input
                ref="shareUrlInputRef"
                type="text"
                class="share-popover-input"
                readonly
                :value="shareUrl"
                :aria-label="t.playground.share.linkLabel"
                @focus="selectShareUrl"
                @click="selectShareUrl"
              />
              <button
                type="button"
                class="share-popover-copy"
                :class="{ 'is-copied': shareCopied }"
                @click="copyShareUrl"
              >
                {{ shareCopied ? t.playground.share.copiedShort : t.playground.share.copyAgain }}
              </button>
            </div>
            <p class="share-popover-note">{{ t.playground.share.snapshotNote }}</p>
            <p v-if="shareLongUrlWarning" class="share-popover-warning" role="status">
              {{ shareLongUrlWarning }}
            </p>
          </div>
        </div>
        <span class="sr-only" role="status" aria-live="polite">
          {{ shareCopied ? t.playground.share.copied : "" }}
        </span>

        <button
          type="button"
          class="toolbar-icon-btn toolbar-fullscreen-btn"
          @click="toggleFullscreen"
          :aria-label="isFullscreen ? t.playground.exitFullscreen : t.playground.fullscreen"
          :title="isFullscreen ? t.playground.exitFullscreen : t.playground.fullscreen"
        >
          <svg v-if="!isFullscreen" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><path d="M21 3H13.5L16.5429 6.04289L13.2929 9.29289L14.7071 10.7071L17.9571 7.45711L21 10.5V3ZM3 21H10.5L7.45711 17.9571L10.7071 14.7071L9.29289 13.2929L6.04289 16.5429L3 13.5V21Z"></path></svg>
          <svg v-else xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><path d="M20.5 11.0001H13V3.50008L16.0429 6.54297L19.2929 3.29297L20.7071 4.70718L17.4571 7.95718L20.5 11.0001ZM3.50008 13H11.0001V20.5L7.95718 17.4571L4.70718 20.7071L3.29297 19.2929L6.54297 16.0429L3.50008 13Z"></path></svg>
        </button>
      </div>
    </div>
    
    <div
      v-if="shareNotice"
      class="share-notice"
      :class="`is-${shareNotice.kind}`"
      role="status"
      aria-live="polite"
    >
      <span>{{ shareNotice.text }}</span>
      <button
        type="button"
        class="share-notice-dismiss"
        @click="dismissShareNotice"
      >
        {{ t.playground.share.dismiss }}
      </button>
    </div>

    <div class="playground-main-frame">
      <!-- Mobile View Switcher (Editor / Preview Tabs) -->
      <div class="mobile-pane-switcher">
        <button
          type="button"
          class="mobile-pane-btn"
          :class="{ active: mobileTab === 'editor' }"
          @click="mobileTab = 'editor'"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256">
            <path d="M227.31,73.37,182.63,28.68a16,16,0,0,0-22.63,0L36.69,152A15.86,15.86,0,0,0,32,163.31V208a16,16,0,0,0,16,16H92.69A15.86,15.86,0,0,0,104,219.31L227.31,96a16,16,0,0,0,0-22.63ZM92.69,208H48V163.31l88-88L180.69,120ZM192,108.68,147.31,64l24-24L216,84.68Z"></path>
          </svg>
          {{ t.playground.mobileTabs.editor }}
          <span v-if="errorFiles.size > 0" class="mobile-tab-dot dot-error"></span>
        </button>

        <button
          type="button"
          class="mobile-pane-btn"
          :class="{ active: mobileTab === 'preview' }"
          @click="mobileTab = 'preview'"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256">
            <path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.47,133.47,0,0,1,231,128,133.33,133.33,0,0,1,207.93,158.75C185.67,180.81,158.78,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z"></path>
          </svg>
          {{ t.playground.mobileTabs.preview }}
          <span v-if="hasBlocking" class="mobile-tab-dot dot-error"></span>
          <span v-else-if="diagnostics.length > 0" class="mobile-tab-dot dot-warning"></span>
        </button>
      </div>

      <div
        class="playground-workspace"
        :class="{
          'is-dragging': isDragging,
        }"
      >
        <!-- Main Workspace Area: Editor + Splitter + Output (+ Diagnostics) -->
        <div class="workspace-main">
          <div class="workspace-panes" :style="{ '--left-width': leftPanelWidth + '%' }">
            <!-- Left Column: Editor & Options -->
            <div class="playground-col left-col" :class="{ 'is-mobile-active': mobileTab === 'editor' }">
              <GramFileTabs
                ref="fileTabsRef"
                :files="[...files.keys()]"
                :active-file="selectedTab"
                :entry-file="entryFile"
                :error-files="errorFiles"
                :editor-panel-id="EDITOR_PANEL_ID"
                :pinned-tab="DATABASE_TAB"
                :pinned-tab-label="t.playground.database.tabLabel"
                @select="selectFile"
                @add="addFile"
                @rename="renameFile"
                @remove="removeFile"
                @done-rename="handleDoneRename"
              />
              <div
                class="editor-wrapper"
                :id="EDITOR_PANEL_ID"
                role="tabpanel"
                :aria-labelledby="activeTabId"
                tabindex="-1"
              >
                <GramDatabase
                  v-if="databaseMounted"
                  v-show="databaseOpen"
                  :source="databaseSource"
                  :dirty="databaseDirty"
                  :error="databaseError"
                  :error-offset="databaseErrorOffset"
                  @loaded="handleDatabaseLoaded"
                  @change="handleDatabaseChange"
                  @reset="handleDatabaseReset"
                />
                <GramEditor
                  v-show="!databaseOpen"
                  ref="editorRef"
                  :files="files"
                  :active-file="activeFile"
                  @update:files="(path: string, val: string) => files.set(path, val)"
                />
              </div>
            </div>
            
            <!-- Splitter -->
            <div class="playground-splitter" @mousedown.prevent="startDrag">
              <div class="splitter-handle"></div>
            </div>

            <!-- Right Column: Output -->
            <div class="playground-col right-col" :class="{ 'is-mobile-active': mobileTab === 'preview' }">
              <div v-if="activeFile !== entryFile" class="preview-scope-banner">
                {{ t.playground.tabs.previewingStandalone }} <code>{{ activeFile.slice(1) }}</code>
              </div>
              <div class="output-wrapper">
                <GramOutput 
                  :output-id="outputId"
                  :view-tabs="tabs"
                  :inspectors="inspectorMenu"
                  :last-inspector-id="lastInspectorId"
                  @update:output-id="(value: string) => (outputId = value)"
                  :format="format"
                  :pane="pane"
                  :content="outputContent"
                  :format-options="formatOptions"
                  :can-print="canPrint"
                  @print="printCurrentView"
                  @update:format="(value: Format) => (format = value)"
                  :blocking-diagnostics="blockingDiagnostics"
                  @open-scale="openStudio('scale')"
                  @jump="handleJump"
                >
                </GramOutput>
              </div>
            </div>
          </div>

          <!-- Bottom Diagnostics Console inside Input/Output Workspace -->
          <GramWarnings
            v-if="diagnostics.length > 0"
            :warnings="diagnostics"
            v-model:collapsed="isConsoleCollapsed"
            @jump="handleJump"
            @show-database="showDatabase"
          />
        </div>

        <!-- Recipe settings Docked / Drawer -->
        <GramDrawer
          :is-open="isDrawerOpen"
          :docked="isWideScreen"
          :title="t.playground.studioTitle"
          :active-count="activeModifiersCount"
          @close="closeStudio"
          @reset="resetAllStudioOptions"
        >
          <GramOptions
            v-model:options="options"
            :shopping-list="jsonData?.shopping_list || []"
            :available-imports="availableImports"
            :stocked-uris="stockedUris"
            :portions="portionsNow"
            :base-portions="basePortions"
            v-model:scale-factor-string="scaleFactorString"
            v-model:scale-target-id="scaleTargetId"
            v-model:scale-target-qty="scaleTargetQty"
            v-model:scale-target-unit="scaleTargetUnit"
            :schedule="schedule"
            :rests="rests"
            :plan="plan"
            :plan-error="planError"
            :serve-suggestions="serveSuggestions"
            :initial-section="drawerInitialSection"
            @update:schedule="(val) => (schedule = val)"
            @update:rests="(val) => (rests = val)"
            @update:plan="(val) => (plan = val)"
            @clear-plan="clearPlan"
            @show-run-sheet="showRunSheet"
            @clear-target="clearTarget"
            @scale-apply="handleScaleApply"
            @toggle-stock="toggleStock"
          />
        </GramDrawer>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gram-playground {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 24px;
  min-width: 0;
  max-width: 100%;
  flex: 1;
}

.gram-playground.is-fullscreen {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  z-index: 100000;
  background-color: var(--sl-color-bg);
  margin: 0;
  padding: 1.5rem;
  box-sizing: border-box;
}

.toolbar-studio-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  background-color: var(--sl-color-bg);
  border: 1px solid var(--sl-color-border);
  color: var(--sl-color-text);
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
}

.toolbar-studio-btn:hover {
  border-color: var(--sl-color-gray-3);
  background-color: var(--sl-color-gray-7);
}

.toolbar-studio-btn[aria-expanded="true"] {
  border-color: var(--sl-color-accent);
  background-color: var(--sl-color-gray-7);
}

.toolbar-share-btn.is-copied {
  border-color: var(--sl-color-green-high);
  color: var(--sl-color-green-high);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.share-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border: 1px solid var(--sl-color-border);
  background-color: var(--sl-color-bg-sidebar);
  color: var(--sl-color-text);
  font-size: 13px;
  line-height: 1.4;
}

.share-notice.is-warning {
  border-color: var(--sl-color-orange-high);
}

.share-notice-dismiss {
  flex-shrink: 0;
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 500;
  color: var(--sl-color-text);
  background: var(--sl-color-bg);
  border: 1px solid var(--sl-color-border);
  cursor: pointer;
}

.share-notice-dismiss:hover {
  border-color: var(--sl-color-gray-3);
  background-color: var(--sl-color-gray-7);
}

.toolbar-studio-label {
  display: inline;
}

.toolbar-studio-anchor,
.toolbar-share-anchor {
  position: relative;
  display: flex;
}

.share-popover {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 55;
  width: min(340px, calc(100vw - 24px));
  padding: 12px 14px;
  box-sizing: border-box;
  background-color: var(--sl-color-bg);
  border: 1px solid var(--sl-color-border);
  color: var(--sl-color-text);
  font-size: 13px;
  line-height: 1.45;
}

.share-popover::before {
  content: "";
  position: absolute;
  top: -6px;
  right: 16px;
  width: 10px;
  height: 10px;
  background-color: var(--sl-color-bg);
  border-top: 1px solid var(--sl-color-border);
  border-left: 1px solid var(--sl-color-border);
  transform: rotate(45deg);
}

.share-popover-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.share-popover-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--sl-color-white);
}

.share-popover-status.is-copied {
  color: var(--sl-color-green-high);
}

.share-popover-status.is-warning {
  color: var(--sl-color-orange-high);
}

.share-popover-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  background: transparent;
  border: 1px solid transparent;
  color: var(--sl-color-gray-3);
  cursor: pointer;
  flex-shrink: 0;
}

.share-popover-close:hover {
  color: var(--sl-color-text);
  border-color: var(--sl-color-border);
  background-color: var(--sl-color-gray-7);
}

.share-popover-url-row {
  display: flex;
  align-items: stretch;
  gap: 6px;
  margin-bottom: 10px;
}

.share-popover-input {
  flex: 1 1 0;
  min-width: 0;
  height: 32px;
  padding: 0 8px;
  box-sizing: border-box;
  font-family: var(--sl-font-mono);
  font-size: 12px;
  color: var(--sl-color-text);
  background-color: var(--sl-color-bg-sidebar);
  border: 1px solid var(--sl-color-border);
}

.share-popover-input:focus {
  outline: 2px solid var(--sl-color-accent);
  outline-offset: -1px;
}

.share-popover-copy {
  flex-shrink: 0;
  height: 32px;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 500;
  color: var(--sl-color-text);
  background-color: var(--sl-color-bg);
  border: 1px solid var(--sl-color-border);
  cursor: pointer;
}

.share-popover-copy:hover {
  border-color: var(--sl-color-gray-3);
  background-color: var(--sl-color-gray-7);
}

.share-popover-copy.is-copied {
  border-color: var(--sl-color-green-high);
  color: var(--sl-color-green-high);
}

.share-popover-note {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--sl-color-gray-2);
}

.share-popover-warning {
  margin: 8px 0 0;
  padding-top: 8px;
  border-top: 1px solid var(--sl-color-hairline);
  font-size: 12px;
  line-height: 1.4;
  color: var(--sl-color-orange-high);
}

.toolbar-studio-btn.has-hint {
  border-color: var(--sl-color-accent);
  animation: settings-hint-pulse 2s ease-out 3;
}

@keyframes settings-hint-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--sl-color-accent) 55%, transparent); }
  70% { box-shadow: 0 0 0 8px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}

.settings-hint {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 50;
  width: min(280px, calc(100vw - 32px));
  padding: 12px 14px;
  background-color: var(--sl-color-accent-high);
  color: var(--sl-color-black);
  font-size: 13px;
  line-height: 1.45;
}

.settings-hint::before {
  content: "";
  position: absolute;
  top: -6px;
  right: 16px;
  width: 12px;
  height: 12px;
  background-color: inherit;
  transform: rotate(45deg);
}

.settings-hint p {
  margin: 0 0 10px;
}

.settings-hint-dismiss {
  display: block;
  margin-left: auto;
  padding: 4px 12px;
  background-color: var(--sl-color-black);
  color: var(--sl-color-white);
  border: none;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .toolbar-studio-btn.has-hint {
    animation: none;
  }
}

.active-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 2px;
  font-size: 10px;
  font-weight: 700;
  border-radius: 50px;
  background-color: var(--sl-color-accent);
  color: #1a1613;
}

.playground-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-radius: 8px;
  gap: 12px;
  flex-wrap: wrap;
}

.toolbar-left h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  border: none;
  padding: 0;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.toolbar-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.toolbar-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.toolbar-subtitle {
  margin: 0;
  font-size: 12px;
  line-height: 1.3;
  color: var(--sl-color-gray-3);
}

.status-badge {
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--sl-color-hairline);
  margin-top: 1px;
  background: transparent;
  cursor: default;
}

.status-badge.is-clickable {
  cursor: pointer;
  transition: all 0.15s;
}

.status-badge.is-clickable:hover {
  background-color: var(--sl-color-gray-7);
}

/*
 * The -high variants (not the flat hex values used previously) are the
 * only reliable way to clear 4.5:1 text contrast against --sl-color-bg
 * *and* the is-clickable:hover --sl-color-gray-7 background in both
 * light and dark mode.
 */
.status-badge.valid {
  color: var(--sl-color-green-high);
}

.status-badge.warning {
  color: var(--sl-color-orange-high);
}

.status-badge.invalid {
  color: var(--sl-color-red-high);
}

.toolbar-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.toolbar-label {
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--sl-color-gray-3);
  white-space: nowrap;
}

.toolbar-right {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.toolbar-icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 11px;
  border: 1px solid var(--sl-color-border);
  background-color: var(--sl-color-bg);
  cursor: pointer;
  color: var(--sl-color-gray-3);
  transition: all 0.2s;
}

.toolbar-icon-btn:hover {
  border-color: var(--sl-color-gray-3);
  background-color: var(--sl-color-gray-7);
  color: var(--sl-color-text);
}

.playground-main-frame {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

/* Mobile / Medium Pane Switcher */
.mobile-pane-switcher {
  display: none;
  background-color: var(--sl-color-bg-sidebar);
  border: 1px solid var(--sl-color-border);
  margin-bottom: 8px;
}

.mobile-pane-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 8px 12px;
  font-size: 13px;
  color: var(--sl-color-gray-3);
  background: var(--sl-color-gray-7);
  border: none;
  cursor: pointer;
}

.mobile-pane-btn:first-child {
  border-right: 1px solid var(--sl-color-border);
}

.mobile-pane-btn.active {
  background-color: var(--sl-color-bg);
  color: var(--sl-color-text);
  font-weight: 600;
}

.mobile-tab-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.mobile-tab-dot.dot-error {
  background-color: var(--sl-color-red);
}

.mobile-tab-dot.dot-warning {
  background-color: var(--sl-color-orange);
}

@media (max-width: 767px) {
  .mobile-pane-switcher {
    display: flex;
  }
}


/* Workspace & Split Pane */
.playground-workspace {
  display: flex;
  height: calc(100vh - 200px);
  min-height: 520px;
  position: relative;
  min-width: 0;
  max-width: 100%;
  gap: 8px;
}

.gram-playground.is-fullscreen .playground-workspace {
  flex: 1;
  height: 100%;
  min-height: 0;
}

.playground-workspace.is-dragging {
  cursor: col-resize;
  user-select: none;
}

.workspace-main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  height: 100%;
  position: relative;
  border: 1px solid var(--sl-color-border);
  background-color: var(--sl-color-bg);
  overflow: hidden;
}

.workspace-panes {
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
  position: relative;
}

.playground-col {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
}

.left-col {
  width: var(--left-width, 50%);
  border-right: 1px solid var(--sl-color-border);
}

.editor-wrapper {
  flex: 1;
  position: relative;
  min-height: 0;
}

.playground-splitter {
  width: 8px;
  margin-left: -4px;
  margin-right: -4px;
  cursor: col-resize;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  transition: background-color 0.2s;
}

.playground-splitter:hover,
.playground-workspace.is-dragging .playground-splitter {
  background-color: rgba(59, 130, 246, 0.2);
}

.splitter-handle {
  width: 2px;
  height: 24px;
  background-color: var(--sl-color-border);
  border-radius: 1px;
}

.playground-splitter:hover .splitter-handle,
.playground-workspace.is-dragging .splitter-handle {
  background-color: #3b82f6;
}

.right-col {
  flex: 1;
  background-color: var(--sl-color-bg);
  min-width: 0;
  position: relative;
}

.preview-scope-banner {
  padding: 6px 12px;
  background-color: var(--sl-color-bg-sidebar);
  border-bottom: 1px solid var(--sl-color-border);
  font-size: 11px;
  color: var(--sl-color-gray-3);
  display: flex;
  align-items: center;
  gap: 6px;
}

.preview-scope-banner code {
  font-family: var(--sl-font-mono);
  font-variant-ligatures: none;
  color: var(--sl-color-text);
  font-weight: 600;
}

.output-wrapper {
  height: 100%;
}

/* Mobile Responsive Overrides */
@media (max-width: 767px) {
  .playground-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .toolbar-left {
    display: flex;
    width: 100%;
  }

  .toolbar-title-group {
    width: 100%;
  }

  .toolbar-title-row {
    justify-content: space-between;
    width: 100%;
  }

  .toolbar-right {
    display: flex;
    width: 100%;
    flex-wrap: nowrap;
    align-items: center;
    gap: 6px;
  }

  .toolbar-right .toolbar-item {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    align-items: center;
  }

  .toolbar-right .toolbar-label {
    display: none;
  }

  .toolbar-right .toolbar-item .gram-select {
    flex: 1 1 0;
    min-width: 0;
    width: 100%;
  }

  .toolbar-right .toolbar-studio-anchor,
  .toolbar-right .toolbar-share-anchor,
  .toolbar-right .toolbar-studio-btn,
  .toolbar-right .toolbar-icon-btn {
    flex-shrink: 0;
  }

  .toolbar-studio-label {
    display: none;
  }

  .toolbar-studio-btn {
    position: relative;
    width: 40px;
    padding: 0;
    justify-content: center;
    gap: 0;
  }

  .toolbar-studio-btn .active-badge {
    position: absolute;
    top: -5px;
    right: -5px;
    min-width: 16px;
    height: 16px;
    padding: 0 3px;
    box-sizing: border-box;
    border: 1.5px solid var(--sl-color-bg);
  }

  .settings-hint {
    width: min(280px, calc(100vw - 72px));
  }

  .toolbar-fullscreen-btn {
    display: none;
  }

  .gram-playground.is-fullscreen .toolbar-fullscreen-btn {
    display: flex;
  }

  .playground-workspace {
    height: calc(100dvh - 180px);
    min-height: 440px;
    flex-direction: column;
  }

  .workspace-main {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
  }

  .workspace-panes {
    display: flex;
    flex-direction: column;
    width: 100%;
    flex: 1;
    min-height: 0;
  }

  .playground-splitter {
    display: none;
  }

  .playground-col.left-col {
    width: 100% !important;
    border-right: none;
    display: none;
  }

  .playground-col.right-col {
    width: 100% !important;
    display: none;
  }

  .playground-col.left-col.is-mobile-active,
  .playground-col.right-col.is-mobile-active {
    display: flex;
  }
}
</style>
