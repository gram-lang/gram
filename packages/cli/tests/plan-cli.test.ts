import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "citty";
import { loadConfig } from "../src/core/config";
import { ExitCode, GramCLIError, getErrorMessage } from "../src/errors";
import { PLAN_ARGS, runPlan } from "../src/services/plan-run";
import { cliEnv } from "./helpers";

/*
 * `gram plan` from the flags to the sheet and the calendar. The combinations
 * of flags run in this process, through what the command runs (`runPlan`,
 * the flags read by citty as `runCommand` reads them); a few smoke tests
 * still start the real CLI as a process, so what a user sees end to end, the
 * exit code and the absence of a stack included, stays checked. The other
 * commands (`view`, `export`, `print`, `build`) are started as processes too.
 */

const ENTRY = join(import.meta.dir, "..", "src", "index.ts");

const BREAD = `---
title: Country bread
---

## Dough ->&dough

[Mix] Mix @flour{500g} with @water{350ml} and knead ~{20min}.

[Rise] Let it rise ~_{8-16h}.

## Bake

[Bake] Shape &dough{850g} and bake for ~{30min}.
`;

let dir: string;
let recipe: string;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "gram-cli-plan-"));
	recipe = join(dir, "bread.gram");
	await writeFile(recipe, BREAD, "utf-8");
});

afterAll(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** `gram` in the test project, with `env` set for this run (a `LANG`). */
function gramWith(env: Record<string, string>, ...args: string[]) {
	const run = Bun.spawnSync([process.execPath, ENTRY, ...args], {
		cwd: dir,
		env: cliEnv(env),
	});
	const strip = (b: Uint8Array) =>
		new TextDecoder().decode(b).replace(/\x1b\[[0-9;]*m/g, "");
	return { code: run.exitCode, out: strip(run.stdout), err: strip(run.stderr) };
}

const gram = (...args: string[]) => gramWith({}, ...args);

const strip = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "");

/**
 * `gram plan …` in this process, in `cwd`, with `env` set as for a spawned
 * run: what it writes on stdout and stderr, and the exit code the command
 * would end with (an error's message goes on stderr, as `exitOnError` says
 * it).
 */
async function planAt(
	cwd: string,
	env: Record<string, string>,
	...args: string[]
): Promise<{ code: number; out: string; err: string }> {
	expect(args[0]).toBe("plan");
	const rawArgs = args.slice(1);
	let out = "";
	let err = "";
	try {
		await runPlan(parseArgs(rawArgs, PLAN_ARGS), rawArgs, {
			config: await loadConfig(cwd),
			cwd,
			env: cliEnv(env),
			stdout: (text) => {
				out += text;
			},
			stderr: (text) => {
				err += text;
			},
		});
		return { code: ExitCode.Ok, out: strip(out), err: strip(err) };
	} catch (error) {
		err += getErrorMessage(error);
		return {
			code: error instanceof GramCLIError ? error.exitCode : ExitCode.Error,
			out: strip(out),
			err: strip(err),
		};
	}
}

/** `gram plan …` in this process, in the test project. */
const plan = (...args: string[]) => planAt(dir, {}, ...args);

const PLAN = [
	"plan",
	"bread.gram",
	"--serve",
	"2026-10-11 13:00",
	"--tz",
	"Europe/Paris",
	"--now",
	"2026-10-01T09:00:00Z",
];

describe("gram plan", () => {
	it("prints the sheet in the language of the project, backward from the service", () => {
		const { code, out } = gram(...PLAN, "--available", "08:00-22:00");
		expect(code).toBe(0);
		expect(out).toContain("Run sheet — Country bread");
		expect(out).toContain("For Sunday, October 11 at 13:00");
		expect(out).toContain("SATURDAY, OCTOBER 10");
		expect(out).toMatch(/SUN 11\s+▮ 12:30 – 13:00\s+Bake/);
	});

	it("writes the times in 12 hours with --clock 12h", async () => {
		const { code, out } = await plan(
			...PLAN,
			"--available",
			"08:00-22:00",
			"--clock",
			"12h",
		);
		expect(code).toBe(0);
		const text = out.replace(/\u202f/g, " ");
		expect(text).toContain("For Sunday, October 11 at 1:00 PM");
		expect(text).toMatch(/SUN 11\s+▮ 12:30 – 1:00 PM\s+Bake/);
		expect(text).not.toMatch(/\b1[3-9]:\d\d\b|\b2[0-3]:\d\d\b/);
	});

	it("follows the region of the machine's locale, not the language of the recipe", async () => {
		const at = async (env: Record<string, string>, ...extra: string[]) =>
			(await planAt(dir, env, ...PLAN, "--available", "08:00-22:00", ...extra))
				.out;
		// LC_TIME, which the tests set to C, comes before LANG.
		expect(await at({ LC_TIME: "en_US.UTF-8" })).toMatch(/1:00\sPM/);
		expect(await at({ LC_TIME: "en_GB.UTF-8" })).toContain("at 13:00");
		expect(await at({ LC_TIME: "fr_FR.UTF-8" })).toContain("at 13:00");
		expect(await at({ LC_TIME: "en_US.UTF-8" }, "--clock", "24h")).toContain(
			"at 13:00",
		);
	});

	it("rejects an unknown --clock", async () => {
		const { code, out, err } = await plan(...PLAN, "--clock", "am-pm");
		expect(code).toBe(1);
		expect(`${out}${err}`).toContain('Unknown --clock value "am-pm"');
	});

	it("stretches the rest to keep the kneading out of the night, and says so", async () => {
		const { out } = await plan(...PLAN, "--available", "08:00-22:00");
		expect(out).toMatch(/SAT 10\s+▮ 21:\d\d – 22:\d\d\s+Dough/);
		expect(out).toMatch(/Dough : Rise extended to 14\sh 30\smin/);
	});

	it("starts in the night when nothing says otherwise, and does not stretch", async () => {
		const { out } = await plan(...PLAN);
		expect(out).toMatch(/SUN 11\s+▮ 04:\d\d – 04:\d\d\s+Dough/);
		expect(out).not.toContain("extended");
	});

	it("reads availability by weekday: Saturday ending at 20:00 leaves no way to fit the kneading", async () => {
		// The kneading has to end the evening before, and the longest rest (16 h)
		// cannot reach back from 12:30 on Sunday to 20:00 on Saturday.
		const { out } = await plan(
			...PLAN,
			"--available",
			"08:00-22:00",
			"--available",
			"sat=09:00-20:00",
		);
		expect(out).toContain("falls when you are not available");
		const open = (
			await plan(
				...PLAN,
				"--available",
				"08:00-22:00",
				"--available",
				"sat=09:00-23:00",
			)
		).out;
		expect(open).not.toContain("falls when you are not available");
	});

	it("reports what it could not fix", async () => {
		const { out } = await plan(
			...PLAN,
			"--available",
			"08:00-22:00",
			"--available",
			"2026-10-10=none",
			"--available",
			"2026-10-11=none",
		);
		expect(out).toContain("To fix");
	});

	it("writes markdown, html or json", async () => {
		expect((await plan(...PLAN, "--format", "md")).out).toContain(
			"# Run sheet — Country bread",
		);
		expect((await plan(...PLAN, "--format", "html")).out).toContain(
			'<section class="gram-run-sheet">',
		);
		const json = JSON.parse((await plan(...PLAN, "--format", "json")).out);
		expect(Object.keys(json)).toEqual(["plan", "runSheet"]);
		expect(json.plan.serveAt).toBe("2026-10-11T13:00");
	});

	it("follows --rests", async () => {
		const shortest = (await plan(...PLAN, "--rests", "shortest")).out;
		const longest = (await plan(...PLAN, "--rests", "longest")).out;
		expect(shortest).toMatch(/Dough : Rise 8–16\sh/);
		expect(longest).toMatch(/Dough : Rise 16\sh \(8–16\sh\)/);
	});

	it("writes a calendar, in UTC, stamped from --now, with the status on stderr", async () => {
		const path = join(dir, "bread.ics");
		const { code, out, err } = gram(...PLAN, "--format", "json", "--ics", path);
		expect(code).toBe(0);
		expect(() => JSON.parse(out)).not.toThrow();
		expect(err).toContain("Calendar written to");
		const ics = await readFile(path, "utf-8");
		expect(ics).toContain("BEGIN:VCALENDAR");
		expect(ics).toContain("DTSTAMP:20261001T090000Z");
		expect(ics).toContain("DTEND:20261011T110000Z");
		expect(ics).toContain("BEGIN:VALARM");
	});

	it("warns when the first task should already have started", async () => {
		const { out } = await plan(
			...PLAN.slice(0, -1),
			"2026-10-11T09:00",
			"--available",
			"00:00-24:00",
		);
		expect(out).toContain("The first task should have started");
	});

	it("takes its kit from --mise-en-place in text, Markdown, HTML and the calendar", async () => {
		// The glaze is asked for at the second section: by section it is taken out
		// on the day of the glaze, upfront on the first visit.
		await writeFile(
			join(dir, "tart.gram"),
			"---\ntitle: Tart\n---\n\n## Pastry ->&pastry ~{-1d}\n\n[Mix] Mix @flour{200g}.\n\n## Glaze\n\n[Cover] Cover &pastry with @jam{80g}.\n",
			"utf-8",
		);
		const args = (mode: string, ...more: string[]) => [
			"plan",
			"tart.gram",
			"--serve",
			"2026-10-11 13:00",
			"--tz",
			"Europe/Paris",
			"--now",
			"2026-10-01T09:00:00Z",
			"--mise-en-place",
			mode,
			...more,
		];
		const firstVisit = (out: string, marker: RegExp) =>
			(out.split(marker)[1] ?? "").split(
				/before leaving|en partant|run-sheet-leaving/i,
			)[0] ?? "";
		for (const [format, marker] of [
			["text", /SATURDAY|SAMEDI/],
			["md", /^## Saturday/m],
			["html", /run-sheet-day/],
		] as const) {
			const by = (await plan(...args("per-section", "--format", format))).out;
			const up = (await plan(...args("upfront", "--format", format))).out;
			expect(firstVisit(by, marker)).not.toContain("jam");
			expect(firstVisit(up, marker)).toContain("jam");
		}
		const ics = join(dir, "tart.ics");
		await plan(...args("upfront", "--ics", ics));
		expect(await Bun.file(ics).text()).toContain("jam 80 g");
	});

	it("refuses a bad serving time, zone, availability or format", async () => {
		for (const bad of [
			["--serve", "sunday"],
			["--tz", "Mars/Olympus"],
			["--available", "8-22"],
			["--format", "pdf"],
			["--rests", "slowest"],
			["--mise-en-place", "later"],
		]) {
			const args = [...PLAN];
			const at = args.indexOf(bad[0]!);
			if (at === -1) args.push(...bad);
			else args[at + 1] = bad[1]!;
			const { code } = await plan(...args);
			expect(code).toBe(1);
		}
	});

	it("refuses a day the calendar does not have, or a present it cannot read, with a message and no stack", () => {
		for (const [bad, said] of [
			[
				["--serve", "2026-02-30 20:00"],
				"2026-02-30 is not a day of the calendar",
			],
			[
				["--available", "2026-02-30=none"],
				'Unknown --available key "2026-02-30"',
			],
			[["--now", "banana"], 'Expected --now like "2026-10-11T11:00:00Z"'],
		] as const) {
			const args = [...PLAN];
			const at = args.indexOf(bad[0]);
			if (at === -1) args.push(...bad);
			else args[at + 1] = bad[1];
			const { code, out, err } = gram(...args);
			expect(code).toBe(1);
			expect(out + err).toContain(said);
			expect(out + err).not.toContain("    at ");
		}
	});
});

describe("gram plan without a serving time", () => {
	const RELATIVE = [
		"plan",
		"bread.gram",
		"--tz",
		"Europe/Paris",
		"--available",
		"08:00-22:00",
		"--now",
		"2026-10-10T10:00",
	];

	it("writes the days before the service, with no date, and the earliest it could be ready", async () => {
		const { code, out } = await plan(...RELATIVE);
		expect(code).toBe(0);
		expect(out).toContain("Run sheet — Country bread");
		expect(out).toMatch(/Day D\s+▮ ~ \d+\smin/);
		expect(out).not.toContain("For Sunday");
		expect(out).toContain("Ready as early as");
		expect(out).toContain("if you start now.");
	});

	it("gives the earliest in JSON too, next to the sheet", async () => {
		const json = JSON.parse((await plan(...RELATIVE, "--format", "json")).out);
		expect(json.plan).toBeUndefined();
		expect(json.runSheet.mode).toBe("relative");
		expect(json.earliest.serveAt).toMatch(/^2026-10-/);
	});

	it("needs --serve for a calendar", async () => {
		const { code, out, err } = await plan(
			...RELATIVE,
			"--ics",
			join(dir, "x.ics"),
		);
		expect(code).toBe(1);
		expect(`${out}${err}`).toContain("--ics needs --serve");
	});
});

describe("gram plan --find", () => {
	const FIND = [
		"plan",
		"bread.gram",
		"--tz",
		"Europe/Paris",
		"--available",
		"08:00-22:00",
		"--now",
		"2026-10-10T10:00",
		"--find",
		"2026-10-10/2026-10-12",
	];

	it("lists the serving times that work, then those that don't, with why", async () => {
		const { code, out } = await plan(...FIND);
		expect(code).toBe(0);
		expect(out).toMatch(
			/Sunday, October 11 20:00 — start .* · \d visits? to the kitchen/,
		);
		expect(out).toContain("not possible. You would have to start");
	});

	it("tries the meal times it is given", async () => {
		const { out } = await plan(...FIND, "--meal-times", "19:00");
		expect(out).toContain("October 11 19:00");
		expect(out).not.toContain("12:30");
		expect(out).not.toContain("20:00");
	});

	it("tries meal times written in 12 hours", async () => {
		const { code, out } = await plan(...FIND, "--meal-times", "7pm");
		expect(code).toBe(0);
		expect(out).toContain("October 11 19:00");
		expect(out).not.toContain("20:00");
	});

	it("proposes the serving times on the clock asked for", async () => {
		const { out } = await plan(
			...FIND,
			"--meal-times",
			"7pm",
			"--clock",
			"12h",
		);
		expect(out.replace(/\u202f/g, " ")).toContain("October 11 7:00 PM");
		expect(out).not.toContain("19:00");
	});

	it("takes the clock from the project setting, below --clock", async () => {
		const project = await mkdtemp(join(tmpdir(), "gram-cli-clock-"));
		try {
			await mkdir(join(project, ".gram"), { recursive: true });
			await writeFile(join(project, ".gram", "config.yaml"), "clock: 12h\n");
			await writeFile(join(project, "bread.gram"), BREAD);
			const run = async (...extra: string[]) =>
				(await planAt(project, {}, ...PLAN, ...extra)).out;
			expect(await run()).toMatch(/at 1:00\sPM/);
			expect(await run("--clock", "24h")).toContain("at 13:00");
		} finally {
			await rm(project, { recursive: true, force: true });
		}
	});

	it("shows the temperatures in the unit of --temperature-unit or the project (1.7)", async () => {
		const project = await mkdtemp(join(tmpdir(), "gram-cli-temperature-"));
		try {
			await mkdir(join(project, ".gram"), { recursive: true });
			await writeFile(
				join(project, ".gram", "config.yaml"),
				"temperatureUnit: fahrenheit\n",
			);
			await writeFile(
				join(project, "bread.gram"),
				BREAD.replace("bake for ~{30min}.", "bake at ^{230°C} for ~{30min}."),
			);
			const run = async (...extra: string[]) =>
				await planAt(
					project,
					{},
					...PLAN,
					"--available",
					"08:00-22:00",
					...extra,
				);
			expect((await run()).out).toContain("446 °F");
			const source = (await run("--temperature-unit", "source")).out;
			expect(source).toContain("230 °C");
			expect(source).not.toContain("°F");
			expect((await run("--temperature-unit", "celsius")).out).toContain(
				"230 °C",
			);

			await writeFile(
				join(project, ".gram", "config.yaml"),
				"temperatureUnit: kelvin\n",
			);
			const bad = await run();
			expect(bad.code).toBe(1);
			expect(bad.err).toContain('Unknown `temperatureUnit` setting "kelvin"');
			expect(bad.err).toContain("gram config set temperatureUnit <value>");
		} finally {
			await rm(project, { recursive: true, force: true });
		}
	});

	it("takes the meal times from the project setting", async () => {
		const project = await mkdtemp(join(tmpdir(), "gram-cli-meals-"));
		try {
			await mkdir(join(project, ".gram"), { recursive: true });
			await writeFile(
				join(project, ".gram", "config.yaml"),
				"mealTimes:\n  - '18:30'\n",
			);
			await writeFile(join(project, "bread.gram"), BREAD);
			const { out } = await planAt(project, {}, ...FIND);
			expect(out).toContain("18:30");
			expect(out).not.toContain("12:30");
		} finally {
			await rm(project, { recursive: true, force: true });
		}
	});

	it("writes JSON candidates and rejections", async () => {
		const json = JSON.parse((await plan(...FIND, "--format", "json")).out);
		expect(json.candidates.length).toBeGreaterThan(0);
		expect(json.rejected.length).toBeGreaterThan(0);
		expect(json.rejected[0].reasons.length).toBeGreaterThan(0);
		expect(json.candidates[0].plan).toBeUndefined();
	});

	it("refuses a bad range, a bad meal time, --serve and html", async () => {
		for (const args of [
			["--find", "tomorrow"],
			["--find", "2026-10-12/2026-10-10"],
			["--meal-times", "noon"],
			["--serve", "2026-10-11 13:00"],
			["--format", "html"],
		]) {
			expect((await plan(...FIND, ...args)).code).toBe(1);
		}
	});
});

describe("--rests on the other commands", () => {
	it("changes the total of gram view, like --mise-en-place does", () => {
		const total = (rests: string) =>
			/Total time: ([^\s│]+(?: \d+m)?)/.exec(
				gram("view", "bread.gram", "--rests", rests).out,
			)?.[1];
		expect(total("shortest")).not.toBe(total("longest"));
	});

	it("is refused when unknown", () => {
		expect(gram("view", "bread.gram", "--rests", "slowest").code).toBe(1);
		expect(gram("export", "bread.gram", "--rests", "slowest").code).toBe(1);
		expect(gram("print", "bread.gram", "--rests", "slowest").code).toBe(1);
	});

	it("is accepted by gram export", () => {
		const out = gram(
			"export",
			"bread.gram",
			"--format",
			"md",
			"--rests",
			"longest",
		);
		expect(out.code).toBe(0);
	});
});

describe("the timezone setting", () => {
	let project: string;

	const inProject = (...args: string[]) => {
		const run = Bun.spawnSync([process.execPath, ENTRY, ...args], {
			cwd: project,
			env: cliEnv(),
		});
		const strip = (b: Uint8Array) =>
			new TextDecoder().decode(b).replace(/\x1b\[[0-9;]*m/g, "");
		return {
			code: run.exitCode,
			out: strip(run.stdout),
			err: strip(run.stderr),
		};
	};
	const withSetting = async (value: string) => {
		await mkdir(join(project, ".gram"), { recursive: true });
		await writeFile(
			join(project, ".gram", "config.yaml"),
			`timezone: ${value}\n`,
			"utf-8",
		);
	};
	const planHere = (...extra: string[]) =>
		planAt(
			project,
			{},
			"plan",
			"bread.gram",
			"--serve",
			"2026-10-11 13:00",
			"--now",
			"2026-10-01T09:00:00Z",
			"--format",
			"json",
			...extra,
		);
	const serveInstant = (out: string) => {
		const plan = JSON.parse(out).plan;
		return plan.recipes[0].blocks.at(-1).end as string;
	};

	beforeAll(async () => {
		project = await mkdtemp(join(tmpdir(), "gram-cli-plan-tz-"));
		await writeFile(join(project, "bread.gram"), BREAD, "utf-8");
	});

	afterAll(async () => {
		await rm(project, { recursive: true, force: true });
	});

	it("is the zone the serving time is read in", async () => {
		await withSetting("America/New_York");
		expect(serveInstant((await planHere()).out)).toBe("2026-10-11T17:00:00Z");
	});

	it("loses to --tz", async () => {
		await withSetting("America/New_York");
		expect(serveInstant((await planHere("--tz", "Europe/Paris")).out)).toBe(
			"2026-10-11T11:00:00Z",
		);
	});

	it("is an error for gram plan only when it is not a zone, naming the setting", async () => {
		await withSetting("Mars/Olympus");
		const { code, err, out } = await planHere();
		expect(code).toBe(1);
		expect(`${err}${out}`).toContain("Mars/Olympus");
		expect(`${err}${out}`).toContain("timezone");
	});

	it("does not stop the other commands, whatever it holds", async () => {
		await withSetting("Mars/Olympus");
		expect(inProject("view", "bread.gram").code).toBe(0);
		expect(inProject("build", "bread.gram").code).toBe(0);
	});

	it("still lets --tz rescue a bad setting", async () => {
		await withSetting("Mars/Olympus");
		expect((await planHere("--tz", "Europe/Paris")).code).toBe(0);
	});
});

describe("the run sheet with the recipe, in export and print", () => {
	const SERVE = [
		"--serve",
		"2026-10-11 13:00",
		"--tz",
		"Europe/Paris",
		"--available",
		"08:00-22:00",
		"--now",
		"2026-10-01T09:00:00Z",
	];

	it("gram view reads the recipe at any time: no hour, no day, no plan", () => {
		const { out } = gram("view", "bread.gram", "--no-pager");
		expect(out).not.toContain("around");
		expect(out).not.toContain("Served");
		expect(out).not.toContain("Run sheet");
	});

	it("gram export writes the recipe by default, and the run sheet alone with --view run-sheet", async () => {
		const path = join(dir, "annotated.md");
		const a = gram("export", "bread.gram", "--format", "md", "-o", path);
		expect(a.code).toBe(0);
		const recipe = await readFile(path, "utf-8");
		expect(recipe).not.toContain("Run sheet");
		expect(recipe).not.toContain("around");

		const b = gram(
			"export",
			"bread.gram",
			"--format",
			"md",
			"-o",
			path,
			"--view",
			"run-sheet",
			...SERVE,
		);
		expect(b.code).toBe(0);
		const sheet = await readFile(path, "utf-8");
		expect(sheet.startsWith("# Run sheet — Country bread")).toBe(true);
		expect(sheet).toContain("- [ ] flour 500 g");
		// The run sheet alone: the recipe is not written before it.
		expect(sheet).not.toContain("Instructions");
	});

	it("gram export lays the run sheet out in days without --serve, next to the recipe file", async () => {
		const { code } = gram(
			"export",
			"bread.gram",
			"--format",
			"md",
			"--view",
			"run-sheet",
		);
		expect(code).toBe(0);
		const md = await readFile(join(dir, "bread.run-sheet.md"), "utf-8");
		expect(md).toContain("# Run sheet — Country bread");
		expect(md).not.toContain("October");
	});

	it("gram export writes the run sheet as a print document, with its styles", async () => {
		const path = join(dir, "annotated.html");
		const { code } = gram(
			"export",
			"bread.gram",
			"--format",
			"html",
			"-o",
			path,
			"--view",
			"run-sheet",
			...SERVE,
		);
		expect(code).toBe(0);
		const html = await readFile(path, "utf-8");
		expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
		expect(html).toContain('<section class="gram-run-sheet">');
		expect(html).toContain(".run-sheet-day");
		expect(html).not.toContain('class="instructions"');
	});

	it("gram print writes it too (without opening a browser)", async () => {
		const { code, out } = gram(
			"print",
			"bread.gram",
			"--no-open",
			"--view",
			"run-sheet",
			...SERVE,
		);
		expect(code).toBe(0);
		const path = /(\/\S*gram_print_\d+\.html)/.exec(out)![1]!;
		const html = await readFile(path, "utf-8");
		expect(html).toContain("Run sheet — Country bread");
	});

	it("gram export writes the run sheet as plain text, next to the recipe file", async () => {
		const { code } = gram(
			"export",
			"bread.gram",
			"--format",
			"text",
			"--view",
			"run-sheet",
		);
		expect(code).toBe(0);
		const text = await readFile(join(dir, "bread.run-sheet.txt"), "utf-8");
		expect(text).toContain("Run sheet — Country bread");
		expect(text).not.toContain("<");
		expect(text).not.toContain("# ");
	});

	it("gram export writes the recipe as plain text, next to the recipe file", async () => {
		const { code } = gram("export", "bread.gram", "--format", "text");
		expect(code).toBe(0);
		const text = await readFile(join(dir, "bread.txt"), "utf-8");
		expect(text).toStartWith("┌─ Country bread ");
		expect(text).not.toContain("<");
		expect(text).not.toContain("# ");
	});

	it("refuses the plan flags with the recipe, and an unknown view", () => {
		for (const args of [
			["export", "bread.gram", "--format", "md", "--available", "08:00-22:00"],
			["export", "bread.gram", "--format", "md", "--serve", "2026-10-11 13:00"],
			["export", "bread.gram", "--format", "md", "--view", "gantt"],
			["print", "bread.gram", "--no-open", "--serve", "2026-10-11 13:00"],
			["print", "bread.gram", "--no-open", "--view", "gantt"],
		]) {
			expect(gram(...args).code).toBe(1);
		}
	});

	it("takes the time zone from the project setting too", async () => {
		const project = await mkdtemp(join(tmpdir(), "gram-cli-annotated-tz-"));
		try {
			await mkdir(join(project, ".gram"), { recursive: true });
			await writeFile(
				join(project, ".gram", "config.yaml"),
				"timezone: Asia/Tokyo\n",
			);
			await writeFile(join(project, "bread.gram"), BREAD);
			const run = Bun.spawnSync(
				[
					process.execPath,
					ENTRY,
					"export",
					"bread.gram",
					"--format",
					"md",
					"-o",
					join(project, "out.md"),
					"--view",
					"run-sheet",
					"--serve",
					"2026-10-11 13:00",
				],
				{ cwd: project, env: cliEnv() },
			);
			expect(run.exitCode).toBe(0);
			const md = await readFile(join(project, "out.md"), "utf-8");
			// Served 13:00 on the wall clock of Tokyo, whatever this machine's zone.
			expect(md).toContain("For Sunday, October 11 at 13:00");
		} finally {
			await rm(project, { recursive: true, force: true });
		}
	});
});

describe("a recipe that imports bases, planned for real", () => {
	const BASE = (title: string, body: string) =>
		`---\ntitle: ${title}\n---\n\n## ${title} ->&${title.toLowerCase()}\n\n${body}\n`;
	const SPONGE = BASE(
		"Sponge",
		"[Whisk] Whisk @eggs{3} with @sugar{60g}.\n\n[Bake] Bake at ^{180C} ~_{12min}.",
	);
	const GLAZE = BASE(
		"Glaze",
		"[Heat] Heat @cream{100g} for ~{5min}.\n\n[Cool] Cool ~_{90min}.",
	);
	const CAKE = `---
title: Layer cake
portions: 6
---

@use "./bases/sponge.gram" as &sponge ~{-1d}
@use "./bases/glaze.gram" as &glaze

## Assemble

[Layer] Layer &sponge and cover it with &glaze ~{10min}.
`;
	let project: string;

	beforeAll(async () => {
		project = await mkdtemp(join(tmpdir(), "gram-cli-use-plan-"));
		await mkdir(join(project, ".gram"), { recursive: true });
		await mkdir(join(project, "bases"), { recursive: true });
		await writeFile(join(project, ".gram", "config.yaml"), "language: en\n");
		await writeFile(join(project, "bases", "sponge.gram"), SPONGE);
		await writeFile(join(project, "bases", "glaze.gram"), GLAZE);
		await writeFile(join(project, "cake.gram"), CAKE);
	});

	afterAll(async () => {
		await rm(project, { recursive: true, force: true });
	});

	const CAKE_PLAN = [
		"plan",
		"cake.gram",
		"--serve",
		"2026-10-17 20:00",
		"--tz",
		"Europe/Paris",
		"--now",
		"2026-10-10T10:00",
	];

	/** The real CLI, as a process: the smoke test of a project with imports. */
	const planIn = (...extra: string[]) => {
		const run = Bun.spawnSync(
			[process.execPath, ENTRY, ...CAKE_PLAN, ...extra],
			{ cwd: project, env: cliEnv() },
		);
		return {
			code: run.exitCode,
			out: new TextDecoder().decode(run.stdout),
		};
	};

	it("takes an imported base into the visits and names its file", () => {
		const { code, out } = planIn();
		expect(code).toBe(0);
		expect(out).toContain("SPONGE — sponge.gram");
		expect(out).toContain("GLAZE — glaze.gram");
		// The sponge is made a day before it is used.
		expect(out).toMatch(/Sponge, made \w+day/);
	});

	it("lists a base kept in stock, and plans no visit for it", async () => {
		const { code, out } = await planAt(
			project,
			{},
			...CAKE_PLAN,
			"--stock",
			"./bases/glaze.gram",
		);
		expect(code).toBe(0);
		expect(out).toContain("glaze, in stock");
		expect(out).not.toContain("glaze.gram, steps");
		expect(out).toContain("SPONGE — sponge.gram");
	});
});
