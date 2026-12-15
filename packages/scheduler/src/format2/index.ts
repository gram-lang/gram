// Format 2 of the planning types: experimental until 2.0 (format 2 RFC).
// Served as `@gram-lang/scheduler/format2`, apart from the stable API.
export type * from "./types";
export {
	type Layout2Result,
	type LayoutOptions2,
	type Plan2,
	type PlanSection2,
	type SchedulingDiagnostic2,
	layout2,
	toPrepItem2,
	toSchedule2,
} from "./layout";
