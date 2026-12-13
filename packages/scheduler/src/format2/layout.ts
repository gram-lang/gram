import { layout } from "../layout";
import type { Task, TaskDuration, TaskGraph } from "../graph";
import type { MiseEnPlaceMode, RestChoice } from "../mode";
import type {
	MiseEnPlaceItem,
	Schedule,
	ScheduleBlock,
	SchedulingDiagnostic,
} from "../types";
import type {
	PrepItem2,
	Schedule2,
	ScheduleBlock2,
	Task2,
	TaskDuration2,
} from "./types";

/**
 * What `layout2` reads of a section: the slice of `Section2` that places it
 * in time (format 2 RFC 2.3). A `Compiled2` section satisfies it as is.
 */
export interface PlanSection2 {
	id: string;
	/** 0 = service day, -1 = the day before. Omitted when 0. */
	day?: number;
	/** Negative seconds before the end of the recipe. */
	deadline?: number;
	/** The id of the intermediate the section as a whole makes. */
	produces?: string;
}

/**
 * What a schedule is laid out from: a `Compiled2` (or any later stage)
 * satisfies it as is, so a consumer replans a document without compiling it
 * again. Sections in document order, tasks in the order of `Compiled2.tasks`.
 */
export interface Plan2 {
	sections: PlanSection2[];
	tasks?: Task2[];
}

export interface LayoutOptions2 {
	/** Where the mise en place goes. Default `perSection`. */
	miseEnPlace?: MiseEnPlaceMode;
	/** How long a passive rest written as a range lasts. Default `shortest`. */
	rests?: RestChoice;
	/**
	 * Seconds to give particular rests, by task id, instead of what `rests`
	 * picks. A value outside the rest's range is ignored.
	 */
	restOverrides?: Record<string, number>;
}

/**
 * What the layout reports and no reader's context changes. Sections by id,
 * every figure in whole seconds, instants counted from the service (0).
 */
export type SchedulingDiagnostic2 =
	| {
			code: "TIME_PARADOX";
			section: string;
			/** Where a dependency pulls the section's end (negative: before service). */
			pulledTo: number;
	  }
	| { code: "TRACK_CONTENTION"; section: string; track: string; delay: number }
	| {
			code: "DAY_OVERFLOW";
			/** The section of the working day's earliest active work. */
			section: string;
			/** 0 = service day, -1 = the day before. */
			day: number;
			/** How far before its 24 h window the working day's active work starts. */
			overflow: number;
	  };

export interface Layout2Result {
	schedule: Schedule2;
	diagnostics: SchedulingDiagnostic2[];
}

/** Format 1 counts in minutes, format 2 in whole seconds. */
const minutes = (s: number) => s / 60;
const seconds = (m: number) => Math.round(m * 60);

function durationIn({ nominal, min, max }: TaskDuration2): TaskDuration {
	const out: TaskDuration = { nominal: minutes(nominal) };
	if (min !== undefined) out.min = minutes(min);
	if (max !== undefined) out.max = minutes(max);
	return out;
}

function itemIn(item: PrepItem2): MiseEnPlaceItem {
	if (item.kind === "prepare")
		return {
			kind: "prepare",
			ref: { type: item.of, id: item.ref },
			duration: minutes(item.duration),
			...(item.intermediate && { intermediate: true as const }),
		};
	// Intentional: `refs` rides along outside `MiseEnPlaceItem`, which
	// `mergeItems` merges with the counts (see its comment). `intermediates`
	// is left out: nothing in the layout reads it, and format 2 does not
	// write it.
	return Object.assign(
		{
			kind: "gather" as const,
			target: item.of,
			count: item.refs.length,
			duration: minutes(item.duration),
		},
		{ refs: [...item.refs] },
	);
}

/**
 * The format 1 graph of a plan. Sections become indexes in document order,
 * steps their rank among the step tasks of their section: the layout only
 * uses a step index to pair a timer with its step and to break ties, and the
 * rank keeps the order of format 1's index (which counts comments too).
 */
function graphOf(plan: Plan2): TaskGraph {
	const section = new Map(plan.sections.map((s, i) => [s.id, i]));
	const indexOf = (id: string) => {
		const i = section.get(id);
		if (i === undefined) throw new Error(`Unknown section "${id}"`);
		return i;
	};
	const stepRank = new Map<string, number>();
	const ranks = new Map<number, number>();
	const tasks = (plan.tasks ?? []).map((t): Task => {
		const s = indexOf(t.section);
		const after = [...(t.after ?? [])];
		const duration = durationIn(t.duration);
		switch (t.kind) {
			case "prep":
				return {
					id: t.id,
					kind: "prep",
					section: s,
					...(t.intermediate !== undefined && { intermediate: t.intermediate }),
					duration,
					items: t.items.map(itemIn),
					after,
				};
			case "step": {
				const rank = ranks.get(s) ?? 0;
				ranks.set(s, rank + 1);
				stepRank.set(t.id, rank);
				return {
					id: t.id,
					kind: "step",
					section: s,
					step: rank,
					duration,
					...(t.produces && { produces: [...t.produces] }),
					...(t.consumes && { consumes: [...t.consumes] }),
					after,
				};
			}
			case "passive": {
				const step = stepRank.get(t.step);
				if (step === undefined)
					throw new Error(`Timer "${t.id}" before its step "${t.step}"`);
				return {
					id: t.id,
					kind: "passive",
					section: s,
					step,
					...(t.track !== undefined && { track: t.track }),
					offset: minutes(t.offset ?? 0),
					duration,
					after,
				};
			}
			default: {
				const unknown: never = t;
				throw new Error(`Unknown task ${JSON.stringify(unknown)}`);
			}
		}
	});
	return {
		tasks,
		sections: plan.sections.map((s) => ({
			day: s.day ? -s.day : 0,
			...(s.deadline !== undefined && { deadline: -minutes(s.deadline) }),
			...(s.produces !== undefined && { intermediate: s.produces }),
		})),
	};
}

/**
 * A format 1 mise en place item in format 2. A gather item keeps the `refs`
 * it was laid out with (empty when it had none).
 */
export function toPrepItem2(item: MiseEnPlaceItem): PrepItem2 {
	if (item.kind === "gather")
		return {
			kind: "gather",
			of: item.target,
			refs: [...((item as { refs?: string[] }).refs ?? [])],
			duration: seconds(item.duration),
		};
	const out: PrepItem2 = {
		kind: "prepare",
		of: item.ref.type,
		ref: item.ref.id,
		duration: seconds(item.duration),
	};
	if (item.intermediate) out.intermediate = true;
	return out;
}

function blockOf(block: ScheduleBlock, service: number): ScheduleBlock2 {
	const out: ScheduleBlock2 = {
		task: block.task,
		start: seconds(block.start) - service,
		end: seconds(block.end) - service,
	};
	if (block.kind === "prep") {
		if (block.deferred) out.deferred = true;
		if (block.items) out.items = block.items.map(toPrepItem2);
	}
	return out;
}

/**
 * A format 1 schedule in format 2: one origin of time, the service (RFC 3.3).
 * Format 1 counts from the first task and its last block ends at
 * `totalTime`: every instant is rounded first, then shifted, so a block still
 * lasts what its task says. `sectionIds` is parallel to the sections the
 * schedule indexes.
 */
export function toSchedule2(
	schedule: Schedule,
	sectionIds: readonly string[],
): Schedule2 {
	const service = seconds(schedule.totalTime);
	return {
		options: { miseEnPlace: schedule.miseEnPlace, rests: schedule.rests },
		totalTime: service,
		activeTime: seconds(schedule.activeTime),
		preparationTime: seconds(schedule.preparationTime),
		idleTime: seconds(schedule.idleTime),
		blocks: schedule.blocks.map((b) => blockOf(b, service)),
		days: schedule.days.map((d) => ({
			day: d.day === 0 ? 0 : -d.day,
			start: seconds(d.start) - service,
			end: seconds(d.end) - service,
			sections: d.sections.map((s) => sectionIds[s] as string),
		})),
	};
}

function diagnosticOf(
	d: SchedulingDiagnostic,
	sectionIds: readonly string[],
): SchedulingDiagnostic2 {
	const section = sectionIds[d.section] as string;
	switch (d.code) {
		case "TIME_PARADOX":
			// Counted back from the end of the ALAP pass, the service.
			return { code: d.code, section, pulledTo: seconds(d.pulledTo) };
		case "TRACK_CONTENTION":
			return {
				code: d.code,
				section,
				track: d.trackName,
				delay: seconds(d.delay),
			};
		case "DAY_OVERFLOW":
			return {
				code: d.code,
				section,
				day: d.day === 0 ? 0 : -d.day,
				overflow: seconds(d.overflowMinutes),
			};
	}
}

/**
 * Lays a format 2 plan out (format 2 RFC 2.3): `{ sections, tasks }` of a
 * `Compiled2`, replanned with other options without compiling again. Pure and
 * deterministic, the plan is never modified. Kitchen lays out the `schedule`
 * of every `Compiled2` with it, so replanning on the document's own options
 * gives back its `schedule`. A plan without tasks gives an empty schedule.
 */
export function layout2(
	plan: Plan2,
	options: LayoutOptions2 = {},
): Layout2Result {
	const overrides = options.restOverrides;
	const { schedule, diagnostics } = layout(graphOf(plan), {
		...(options.miseEnPlace && { miseEnPlace: options.miseEnPlace }),
		...(options.rests && { rests: options.rests }),
		...(overrides && {
			restOverrides: Object.fromEntries(
				Object.entries(overrides).map(([id, s]) => [id, minutes(s)]),
			),
		}),
	});
	const ids = plan.sections.map((s) => s.id);
	return {
		schedule: toSchedule2(schedule, ids),
		diagnostics: diagnostics.map((d) => diagnosticOf(d, ids)),
	};
}
