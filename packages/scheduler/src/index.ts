import { scheduleALAP as scheduleALAPInPlace } from "./alap";

export type {
	PrepTask,
	StepTask,
	Task,
	TaskDuration,
	TaskGraph,
	TaskGraphSection,
	TimerTask,
} from "./graph";
export type {
	MiseEnPlaceItem,
	PassiveTask,
	Schedule,
	ScheduleBlock,
	ScheduledPassiveTask,
	ScheduleDay,
	SchedulingDiagnostic,
	SchedulingSection,
	SectionMiseEnPlace,
	StepSchedule,
	TimeBreakdownItem,
} from "./types";
export type { Timeline } from "./rebase";
export { layout, type LayoutOptions, type LayoutResult } from "./layout";
/**
 * The backward pass of `layout`, which writes on the schedules it is given.
 * Exported only for the deprecated legacy timings of kitchen, which go in
 * 2.0.0 too.
 *
 * @internal
 * @deprecated Since 1.7.0, will be removed in 2.0.0. (Ref: scheduler-schedule-alap-export)
 * Call `layout()`, which runs it on schedules of its own and never modifies
 * the task graph it is given.
 */
export const scheduleALAP: typeof scheduleALAPInPlace = scheduleALAPInPlace;
export { serializeTracks } from "./tracks";
export { computeTimeline } from "./rebase";
export { cloneSchedules } from "./build";
export { addToBreakdown, sumDuration } from "./breakdown";
export { MINUTES_PER_DAY } from "./days";
export {
	DEFAULT_MISE_EN_PLACE_MODE,
	DEFAULT_REST_CHOICE,
	MISE_EN_PLACE_MODES,
	REST_CHOICES,
	type MiseEnPlaceMode,
	type RestChoice,
	isMiseEnPlaceMode,
	isRestChoice,
} from "./mode";
export { project } from "./project";
export { VISIT_GAP_MINUTES, runSheet } from "./runsheet";
export { visitSections } from "./visit";
export { WINDOW_MIN_MINUTES, visitWindows } from "./windows";
export type {
	RunSheet,
	RunSheetAdjustment,
	RunSheetDay,
	RunSheetEntry,
	RunSheetFixedBy,
	RunSheetOptions,
	RunSheetSectionStart,
	RunSheetVisit,
	RunSheetThread,
} from "./runsheet";
export type {
	Availability,
	ProjectedBlock,
	ProjectedPlan,
	ProjectedDay,
	ProjectionContext,
	ProjectionDiagnostic,
	ProjectionInput,
	RestAdjustment,
	TimeRange,
} from "./projection";
export { WEEKDAYS, type Weekday } from "./time";
export {
	isCalendarDate,
	isTimeZone,
	parseInstant,
	parseLocalIso,
	toLocalIso,
	toUtcIso,
} from "./time";
export {
	DEFAULT_MEAL_TIMES,
	EARLIEST_SERVE_HORIZON_DAYS,
	earliestServe,
	findServeTimes,
	parseMealTimes,
	tryServeAt,
} from "./serve";
export type {
	EarliestServe,
	FindServeOptions,
	MealTimesParse,
	ServeCandidate,
	ServeSearch,
} from "./serve";
export {
	type LocalDateTimeParse,
	parseLocalDateTime,
	parseTimeOfDay,
	type TimeOfDayOptions,
} from "./parse-time";
export {
	ALL_DAY,
	type AvailabilityParse,
	type AvailabilityProblem,
	availabilityEntries,
	parseAvailability,
} from "./parse-availability";
