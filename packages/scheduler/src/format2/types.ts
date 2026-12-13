/**
 * The planning part of the format 2 JSON (experimental until 2.0): the
 * types of `tasks` and `schedule`, specified by the format 2 RFC (4.7).
 *
 * They live here, not in kitchen, so the scheduler can read a format 2
 * document (the scheduler never imports kitchen); kitchen re-exports them
 * with the rest of `Compiled2`. Written apart from the internal types of
 * `../types` on purpose: no `Omit<>`, no `extends`. Every duration and
 * instant is a whole number of seconds.
 */

export interface TaskDuration2 {
	/** Whole seconds. */
	nominal: number;
	min?: number;
	max?: number;
	/** The implicit default of 2 min (#406). */
	implicit?: true;
}

export type PrepItem2 =
	| {
			kind: "gather";
			of: "ingredient" | "cookware";
			/** Registry ids, intermediates included; the count is the length. */
			refs: string[];
			/** Whole seconds. */
			duration: number;
	  }
	| {
			kind: "prepare";
			of: "ingredient" | "cookware";
			ref: string;
			/** Whole seconds. */
			duration: number;
			intermediate?: true;
	  };

export type Task2 =
	| {
			kind: "prep";
			id: string;
			/** A section id. */
			section: string;
			/** The intermediate prepared (absent for the section's raw part). */
			intermediate?: string;
			duration: TaskDuration2;
			items: PrepItem2[];
			after?: string[];
	  }
	| {
			kind: "step";
			/** The id of the step itself (`Step2.id`). */
			id: string;
			section: string;
			duration: TaskDuration2;
			produces?: string[];
			consumes?: string[];
			after?: string[];
	  }
	| {
			kind: "passive";
			id: string;
			section: string;
			/** The id of the step the timer starts from (origin of `offset`). */
			step: string;
			track?: string;
			/** Seconds after the step starts (omitted when 0). */
			offset?: number;
			duration: TaskDuration2;
			after?: string[];
	  };

export interface ScheduleBlock2 {
	/** A Task2.id. */
	task: string;
	start: number;
	end: number;
	deferred?: true;
	/** The items laid out here, when the mise en place was split or deferred. */
	items?: PrepItem2[];
}

export interface ScheduleDay2 {
	/** 0 = service day, -1 = the day before. */
	day: number;
	start: number;
	end: number;
	/** Section ids. */
	sections: string[];
}

export interface Schedule2 {
	options: {
		miseEnPlace: "perSection" | "upfront" | "perDay";
		rests: "shortest" | "balanced" | "longest";
	};
	totalTime: number;
	activeTime: number;
	preparationTime: number;
	idleTime: number;
	blocks: ScheduleBlock2[];
	days: ScheduleDay2[];
}
