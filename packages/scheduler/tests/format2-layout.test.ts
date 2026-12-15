import { describe, expect, it } from "bun:test";
import { layout2, type Plan2 } from "../src/format2";

// `## Dough ~{-1d}` kneaded 10 min then rested 50 h, `## Bake` 30 min on the
// day itself: the dough's day overflows its 24 h window.
const dough: Plan2 = {
	sections: [
		{ id: "s0", day: -1, deadline: -86400, produces: "dough" },
		{ id: "s1" },
	],
	tasks: [
		{
			kind: "step",
			id: "s0.0",
			section: "s0",
			duration: { nominal: 600 },
			produces: ["dough"],
		},
		{
			kind: "passive",
			id: "s0.0.t0",
			section: "s0",
			step: "s0.0",
			offset: 600,
			duration: { nominal: 180000 },
		},
		{
			kind: "step",
			id: "s1.0",
			section: "s1",
			duration: { nominal: 1800 },
			consumes: ["dough"],
			after: ["s0.0"],
		},
	],
};

// One step whose rest lasts between 1 and 2 hours.
const rest: Plan2 = {
	sections: [{ id: "a" }],
	tasks: [
		{
			kind: "step",
			id: "a.0",
			section: "a",
			duration: { nominal: 300 },
		},
		{
			kind: "passive",
			id: "a.0.t0",
			section: "a",
			step: "a.0",
			duration: { nominal: 3600, min: 3600, max: 7200 },
		},
	],
};

describe("layout2", () => {
	it("counts in seconds from the service, days back from it", () => {
		const { schedule } = layout2(dough);
		expect(schedule.blocks.at(-1)?.end).toBe(0);
		expect(schedule.totalTime).toBe(600 + 180000 + 1800);
		expect(schedule.days.map((d) => [d.day, d.sections])).toEqual([
			[-1, ["s0"]],
			[0, ["s1"]],
		]);
	});

	it("reports diagnostics by section id, in seconds", () => {
		const { schedule, diagnostics } = layout2(dough);
		const day = schedule.days.find((d) => d.day === -1)!;
		expect(diagnostics).toEqual([
			{
				code: "DAY_OVERFLOW",
				section: "s0",
				day: -1,
				overflow: -2 * 86400 - day.start,
			},
		]);
	});

	it("reads rest overrides in seconds, and only within the range", () => {
		const end = (seconds?: number) =>
			layout2(
				rest,
				seconds === undefined ? {} : { restOverrides: { "a.0.t0": seconds } },
			).schedule.totalTime;
		expect(end()).toBe(3600);
		expect(end(5400)).toBe(5400);
		expect(end(9000)).toBe(3600);
		expect(layout2(rest, { rests: "longest" }).schedule.totalTime).toBe(7200);
	});

	it("says which options it laid out with", () => {
		expect(layout2(rest, { rests: "balanced" }).schedule.options).toEqual({
			miseEnPlace: "perSection",
			rests: "balanced",
		});
	});

	it("gives an empty schedule for a plan without tasks", () => {
		const { schedule, diagnostics } = layout2({ sections: [{ id: "a" }] });
		expect(schedule.blocks).toEqual([]);
		expect(schedule.totalTime).toBe(0);
		expect(diagnostics).toEqual([]);
	});

	it("never modifies the plan", () => {
		const before = structuredClone(dough);
		layout2(dough, { miseEnPlace: "upfront", rests: "longest" });
		expect(dough).toEqual(before);
	});

	it("refuses a task in a section the plan does not have", () => {
		expect(() => layout2({ sections: [], tasks: rest.tasks })).toThrow(
			/Unknown section "a"/,
		);
	});

	it("refuses a timer whose step is not before it", () => {
		const [step, timer] = rest.tasks!;
		expect(() =>
			layout2({ sections: rest.sections, tasks: [timer!, step!] }),
		).toThrow(/before its step/);
	});
});
