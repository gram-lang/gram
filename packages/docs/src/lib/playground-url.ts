import { deflateRawSync } from "node:zlib";
import type { MiseEnPlaceMode, RestChoice } from "@gram-lang/kitchen";
import type { Format, OutputId } from "@gram-lang/renderer";
import {
	INITIAL_OUTPUT_ID,
	outputById,
} from "../components/playground/outputs";
import type { PlanSettings } from "../components/playground/planSettings";
import type { PlaygroundOptions } from "../components/playground/settingsStorage";
import {
	type DatabasePatch,
	type PlaygroundShareState,
	SHARE_DEFAULT_FILE,
	SHARE_DEMO_ID_RE,
	type SharePayloadV1,
	buildSharePayload,
	toBase64Url,
} from "../components/playground/shareState";

export type PlaygroundLocale = "en" | "fr";

export type PlaygroundScaleInput =
	| string
	| number
	| { factor: string | number }
	| { id: string; qty: number; unit?: string };

export type PlaygroundPlanInput = Partial<PlanSettings> & {
	serveAt?: string;
};

export interface PlaygroundUrlBaseOptions {
	lang?: PlaygroundLocale;
	/**
	 * When set, registers the payload under a static build-time demo ID and
	 * emits a short `#demo=<id>` URL backed by `/examples/demos/<id>.json`
	 * instead of an inline `#v1=...` hash.
	 */
	demo?: string;
	/** Optional recipe title injected into the entry file's frontmatter when missing. */
	title?: string;
	view?: OutputId;
	format?: Format;
	scale?: PlaygroundScaleInput;
	stocked?: readonly string[];
	plan?: PlaygroundPlanInput;
	options?: Partial<PlaygroundOptions>;
	schedule?: MiseEnPlaceMode;
	rests?: RestChoice;
	/** Raw `ingredients.yaml` database source replacing the playground default. */
	db?: string;
	/** Delta patch applied on top of the playground's default `ingredients.yaml`. */
	dbPatch?: DatabasePatch;
}

export interface PlaygroundExampleUrlOptions {
	example: string;
	lang?: PlaygroundLocale;
	view?: OutputId;
}

export interface PlaygroundSingleFileUrlOptions
	extends PlaygroundUrlBaseOptions {
	code: string;
	filename?: string;
}

export interface PlaygroundMultiFileUrlOptions
	extends PlaygroundUrlBaseOptions {
	files: Record<string, string> | ReadonlyMap<string, string>;
	entry?: string;
	active?: string;
}

export type PlaygroundUrlOptions =
	| PlaygroundExampleUrlOptions
	| PlaygroundSingleFileUrlOptions
	| PlaygroundMultiFileUrlOptions;

const DEFAULT_PLAN_FROM = "08:00";
const DEFAULT_PLAN_TO = "22:00";
const DEMO_REGISTRY_KEY = Symbol.for("gram.playground.demos");

/**
 * Shared process-wide registry of static demo payloads collected during Astro
 * SSR/build and flushed to `dist/examples/demos/<id>.json` (or served by Vite
 * middleware in `astro dev`).
 */
export function getPlaygroundDemoRegistry(): Map<string, string> {
	const g = globalThis as Record<symbol, Map<string, string> | undefined>;
	if (!g[DEMO_REGISTRY_KEY]) {
		g[DEMO_REGISTRY_KEY] = new Map<string, string>();
	}
	return g[DEMO_REGISTRY_KEY];
}

export function registerPlaygroundDemo(
	id: string,
	payload: SharePayloadV1,
): void {
	const normalized = id.trim();
	if (!SHARE_DEMO_ID_RE.test(normalized)) {
		throw new Error(
			`registerPlaygroundDemo: invalid demo id "${id}" (expected lowercase kebab-case).`,
		);
	}
	const json = JSON.stringify(payload);
	const registry = getPlaygroundDemoRegistry();
	const existing = registry.get(normalized);
	if (existing !== undefined && existing !== json) {
		throw new Error(
			`registerPlaygroundDemo: conflicting payload registered for demo id "${normalized}".`,
		);
	}
	registry.set(normalized, json);
}

function normalizeUri(uri: string): string {
	const trimmed = uri.trim();
	if (!trimmed) return SHARE_DEFAULT_FILE;
	return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

function formatYamlTitle(title: string): string {
	const trimmed = title.trim();
	if (/[:#[\]{}&*!|>'"%@`,?]/.test(trimmed)) {
		return JSON.stringify(trimmed);
	}
	return trimmed;
}

/**
 * Ensures the entry `.gram` source has a frontmatter `title:` without
 * overwriting an existing one. Keeps short docs/homepage snippets compact
 * on the page while giving the Playground a complete recipe header.
 */
export function ensureFrontmatterTitle(source: string, title: string): string {
	const trimmedTitle = title.trim();
	if (!trimmedTitle) return source;
	const fmMatch = source.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
	if (fmMatch) {
		const fmBody = fmMatch[1] ?? "";
		if (/^\s*title\s*:/m.test(fmBody)) {
			return source;
		}
		const rest = source.slice(fmMatch[0].length);
		return `---\ntitle: ${formatYamlTitle(trimmedTitle)}\n${fmBody}\n---${fmMatch[2]}${rest}`;
	}
	return `---\ntitle: ${formatYamlTitle(trimmedTitle)}\n---\n\n${source}`;
}

function normalizeScale(
	scale: PlaygroundScaleInput | undefined,
): PlaygroundShareState["scale"] {
	if (scale === undefined) return undefined;
	if (typeof scale === "string" || typeof scale === "number") {
		return {
			factorString: String(scale),
			targetId: null,
			targetQty: null,
			targetUnit: "",
		};
	}
	if ("factor" in scale) {
		return {
			factorString: String(scale.factor),
			targetId: null,
			targetQty: null,
			targetUnit: "",
		};
	}
	return {
		factorString: "100",
		targetId: scale.id,
		targetQty: scale.qty,
		targetUnit: scale.unit ?? "",
	};
}

function normalizePlan(
	plan: PlaygroundPlanInput | undefined,
): PlanSettings | undefined {
	if (!plan) return undefined;
	return {
		serveAt: plan.serveAt ?? "",
		timeZone: plan.timeZone ?? "",
		from: plan.from ?? DEFAULT_PLAN_FROM,
		to: plan.to ?? DEFAULT_PLAN_TO,
		customWeekdays: Boolean(plan.customWeekdays && plan.weekdays),
		...(plan.weekdays && { weekdays: plan.weekdays }),
	};
}

/**
 * Builds a `#v1=...` or `#example=...` hash synchronously at build time
 * using Node/Bun's `zlib.deflateRawSync`, byte-compatible with the browser's
 * `DecompressionStream("deflate-raw")` decoder in `shareState.ts`.
 */
export function buildPlaygroundHash(input: PlaygroundUrlOptions): string {
	if ("example" in input) {
		const id = input.example.trim();
		if (!id) {
			throw new Error("buildPlaygroundHash: `example` must be non-empty.");
		}
		const params = new URLSearchParams();
		params.set("example", id);
		if (
			input.view &&
			outputById(input.view) &&
			input.view !== INITIAL_OUTPUT_ID
		) {
			params.set("view", input.view);
		}
		return `#${params.toString()}`;
	}

	const files = new Map<string, string>();
	let entryFile: string;
	let activeFile: string;

	if ("code" in input) {
		const uri = input.filename
			? normalizeUri(input.filename)
			: SHARE_DEFAULT_FILE;
		files.set(uri, input.code.trim());
		entryFile = uri;
		activeFile = uri;
	} else {
		const entries =
			input.files instanceof Map
				? [...input.files.entries()]
				: Object.entries(input.files);
		if (entries.length === 0) {
			throw new Error("buildPlaygroundHash: `files` must not be empty.");
		}
		for (const [uri, content] of entries) {
			files.set(normalizeUri(uri), content.trim());
		}
		const firstKey = files.keys().next().value as string;
		const requestedEntry = input.entry ? normalizeUri(input.entry) : firstKey;
		entryFile = files.has(requestedEntry) ? requestedEntry : firstKey;
		const requestedActive = input.active
			? normalizeUri(input.active)
			: entryFile;
		activeFile = files.has(requestedActive) ? requestedActive : entryFile;
	}

	if (input.title) {
		const entryContent = files.get(entryFile);
		if (entryContent !== undefined) {
			files.set(entryFile, ensureFrontmatterTitle(entryContent, input.title));
		}
	}

	const shareState: PlaygroundShareState = {
		files,
		entryFile,
		activeFile,
		...(input.view && { outputId: input.view }),
		...(input.format && { format: input.format }),
		...(input.scale !== undefined && { scale: normalizeScale(input.scale) }),
		...(input.stocked && { stockedUris: input.stocked }),
		...(input.plan && { plan: normalizePlan(input.plan) }),
		...(input.options && { options: input.options }),
		...(input.schedule && { schedule: input.schedule }),
		...(input.rests && { rests: input.rests }),
		...(typeof input.db === "string" && {
			databaseDirty: true,
			databaseSource: input.db.trim(),
			databaseError: null,
		}),
	};

	const payload = buildSharePayload(shareState);

	if (typeof input.db !== "string" && input.dbPatch) {
		const hasSet =
			Boolean(input.dbPatch.s) && Object.keys(input.dbPatch.s ?? {}).length > 0;
		const hasDel = Boolean(input.dbPatch.d && input.dbPatch.d.length > 0);
		if (hasSet || hasDel) {
			payload.dbp = {
				...(hasSet && { s: input.dbPatch.s }),
				...(hasDel && { d: input.dbPatch.d }),
			};
		}
	}

	if (input.demo) {
		const id = input.demo.trim();
		registerPlaygroundDemo(id, payload);
		return `#demo=${id}`;
	}

	const compressed = deflateRawSync(
		Buffer.from(JSON.stringify(payload), "utf-8"),
	);
	return `#v1=${toBase64Url(compressed)}`;
}

/**
 * Builds a complete locale-aware Playground URL (`/play#...` or `/fr/play#...`)
 * at static build time without adding any client-side JavaScript.
 */
export function buildPlaygroundUrl(input: PlaygroundUrlOptions): string {
	const prefix = input.lang === "fr" ? "/fr/play" : "/play";
	return `${prefix}${buildPlaygroundHash(input)}`;
}
