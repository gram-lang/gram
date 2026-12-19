import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAST } from "@gram-lang/parser";
import {
	canonicalFrontmatterKeys,
	compile,
	type CompilationResult,
	FRONTMATTER_KEYS,
} from "../src/index";
import {
	type Compiled2,
	compile2,
	toCompiled2,
	type WarningAnchor2,
	warningAnchors2,
} from "../src/format2";
import { shoppingWithTrace } from "../src/format2/project";
import {
	layout,
	MISE_EN_PLACE_MODES,
	REST_CHOICES,
} from "@gram-lang/scheduler";
import { layout2, toSchedule2 } from "@gram-lang/scheduler/format2";

// The compiled goldens of the conformance suite are the format 1 JSON of the
// reference pipeline: projecting them covers every case without compiling
// again (options, modules and scale factors included).
const CASES = join(import.meta.dir, "..", "..", "..", "conformance", "cases");
const cases = readdirSync(CASES).filter((name) =>
	existsSync(join(CASES, name, "compiled.json")),
);

function golden(name: string): CompilationResult {
	return JSON.parse(readFileSync(join(CASES, name, "compiled.json"), "utf8"));
}

// Every object of the document, with the path that leads to it.
function* objects(
	value: unknown,
	path = "$",
): Generator<[string, Record<string, unknown>]> {
	if (Array.isArray(value)) {
		for (const [i, v] of value.entries()) yield* objects(v, `${path}[${i}]`);
	} else if (typeof value === "object" && value !== null) {
		yield [path, value as Record<string, unknown>];
		for (const [k, v] of Object.entries(value))
			yield* objects(v, `${path}.${k}`);
	}
}

// The closed list of warnings under which an id may resolve nowhere (RFC 4.8).
const DANGLING_CODES = new Set([
	"UNDEFINED_REFERENCE",
	"VARIABLE_NOT_FOUND",
	"RELATIVE_QUANTITY_UNRESOLVED",
]);

// Format 1 keys that must never reach format 2.
const V1_ONLY = new Set([
	"type",
	"raw",
	"count",
	"intermediates",
	"qty",
	"modifiers",
	"minutes",
	"isGhost",
	"isCircular",
	"_usageId",
	"dependencies",
	"intermediate_preparation",
	"retro_planning",
	"default_unit",
	"is_composite",
	"is_intermediate",
]);

describe("format 2 projection: invariants on every conformance case", () => {
	it("finds the cases", () => {
		expect(cases.length).toBeGreaterThan(100);
	});

	for (const name of cases) {
		it(name, () => {
			const v1 = golden(name);
			const doc = toCompiled2(v1);
			expect(doc.format).toBe(2);
			// Deterministic, key order included, and pure: a second projection
			// of a fresh copy writes the same JSON, the input is left as read.
			expect(JSON.stringify(toCompiled2(golden(name)))).toBe(
				JSON.stringify(doc),
			);
			expect(v1).toEqual(golden(name));
			expect(doc.stage).toBe("compiled");

			const problems: string[] = [];
			const usageIds = new Set<string>();
			const ingredients = doc.registry.ingredients;
			// The only warnings that excuse an id resolving nowhere (RFC 4.8).
			const dangling = (doc.warnings ?? []).some((w) =>
				DANGLING_CODES.has(w.code),
			);
			const cookware = doc.registry.cookware ?? {};

			for (const [path, obj] of objects(doc)) {
				for (const [key, v] of Object.entries(obj)) {
					if (v === null) problems.push(`${path}.${key} is null`);
					if (v === false) problems.push(`${path}.${key} is false`);
					// `meta.custom` holds the author's own keys, any name.
					if (V1_ONLY.has(key) && !path.endsWith(".custom"))
						problems.push(`${path}.${key} is a format 1 key`);
				}
				if (obj.kind === "ingredient" || obj.kind === "cookware") {
					const id = obj.usageId as string;
					if (!id) problems.push(`${path} has no usageId`);
					else if (usageIds.has(id))
						problems.push(`${path}: usageId ${id} twice`);
					usageIds.add(id);
					const registry = obj.kind === "ingredient" ? ingredients : cookware;
					// A reference to an intermediate never defined keeps its ref,
					// with a warning of the closed list that says so (RFC 4.8).
					if (!((obj.ref as string) in registry) && !dangling)
						problems.push(`${path}: ref ${obj.ref} not in the registry`);
				}
				if (obj.kind === "declaration" && !((obj.ref as string) in ingredients))
					problems.push(`${path}: declaration ${obj.ref} not in the registry`);
				if (
					(obj.kind === "percent" || obj.kind === "ratio") &&
					!((obj.target as string) in ingredients) &&
					!(obj.status === "ghost" && dangling)
				)
					problems.push(`${path}: target ${obj.target} not in the registry`);
			}
			for (const [i, s] of doc.sections.entries())
				if (s.produces !== undefined && !(s.produces in ingredients))
					problems.push(
						`sections[${i}].produces ${s.produces} not in the registry`,
					);

			// Tasks and schedule: whole seconds, every link to a known task, and
			// a step or a timer lasts what its task says.
			const tasks = new Map((doc.tasks ?? []).map((t) => [t.id, t]));
			const seconds = [
				...(doc.tasks ?? []).flatMap((t) => [
					t.duration.nominal,
					t.duration.min ?? 0,
					t.duration.max ?? 0,
				]),
				...(doc.schedule?.blocks ?? []).flatMap((b) => [b.start, b.end]),
			];
			if (!seconds.every(Number.isInteger))
				problems.push("a duration is not a whole number of seconds");
			for (const t of tasks.values())
				for (const id of t.after ?? [])
					if (!tasks.has(id)) problems.push(`${t.id}: after ${id} unknown`);
			// The shopping list in first-mention order (RFC 4.6).
			const firsts = (doc.shoppingList ?? []).map((e) =>
				Math.min(
					...(e.kind === "item"
						? e.usageIds
						: e.kind === "alternative"
							? e.options.flatMap((o) => o.usageIds)
							: [
									...(e.direct?.usageIds ?? []),
									...e.children.flatMap((c) => c.usageIds),
								]
					).map(Number),
				),
			);
			if (firsts.some((f, i) => i > 0 && f < (firsts[i - 1] ?? 0)))
				problems.push("the shopping list is not in first-mention order");
			// Every line points at mentions of the document.
			for (const [path, obj] of objects(doc.shoppingList ?? []))
				for (const id of (obj.usageIds as string[] | undefined) ?? [])
					if (!usageIds.has(id))
						problems.push(
							`shoppingList${path.slice(1)}: usageId ${id} unknown`,
						);

			// One origin of time, the service: the plan ends at 0.
			const blocks = doc.schedule?.blocks ?? [];
			if (blocks.some((b) => b.end > 0))
				problems.push("a block ends after the service");
			if (blocks.length > 0 && Math.max(...blocks.map((b) => b.end)) !== 0)
				problems.push("the last block does not end at the service");
			for (const b of doc.schedule?.blocks ?? []) {
				const task = tasks.get(b.task);
				if (!task) problems.push(`block of unknown task ${b.task}`);
				else if (
					task.kind !== "prep" &&
					b.end - b.start !== task.duration.nominal
				)
					problems.push(
						`${b.task}: ${b.end} - ${b.start} != ${task.duration.nominal}`,
					);
			}

			// Relations by id only (RFC invariant 2): sections, steps, tasks.
			const sectionIds = new Set(doc.sections.map((s) => s.id));
			if (sectionIds.size !== doc.sections.length)
				problems.push("two sections share an id");
			const stepIds = new Set<string>();
			for (const s of doc.sections)
				for (const item of s.steps) {
					if (item.kind !== "step") continue;
					if (stepIds.has(item.id)) problems.push(`step ${item.id} twice`);
					stepIds.add(item.id);
				}
			for (const t of tasks.values()) {
				if (!sectionIds.has(t.section))
					problems.push(`${t.id}: section ${t.section} unknown`);
				if (t.kind === "step" && !stepIds.has(t.id))
					problems.push(`${t.id}: no step with this id`);
				if (t.kind === "passive" && !stepIds.has(t.step))
					problems.push(`${t.id}: step ${t.step} unknown`);
			}
			for (const [path, obj] of objects(doc.sections))
				if (obj.kind === "timer" && obj.task !== undefined) {
					const task = tasks.get(obj.task as string);
					if (task?.kind !== "passive")
						problems.push(`${path}: task ${obj.task} is not a passive task`);
					// The timer's seconds are its task's duration.
					const secs = obj.seconds as
						| { kind: "single"; value: number }
						| { kind: "range"; min: number; max: number }
						| undefined;
					const d = task?.duration;
					const same =
						secs?.kind === "single"
							? d?.nominal === secs.value
							: secs?.kind === "range" &&
								d?.min === secs.min &&
								d?.max === secs.max;
					if (!same)
						problems.push(`${path}: seconds differ from task ${obj.task}`);
				}
			const linked = [...objects(doc.sections)].filter(
				([, o]) => o.kind === "timer" && o.task !== undefined,
			).length;
			const passives = [...tasks.values()].filter(
				(t) => t.kind === "passive",
			).length;
			if (linked !== passives)
				problems.push(`${linked} timers linked, ${passives} passive tasks`);
			for (const d of doc.schedule?.days ?? [])
				for (const id of d.sections)
					if (!sectionIds.has(id)) problems.push(`day ${d.day}: section ${id}`);
			for (const w of doc.warnings ?? [])
				if (w.section !== undefined && !sectionIds.has(w.section))
					problems.push(`warning ${w.code}: section ${w.section}`);
			// A `ref` says its registry and resolves there; only an undefined
			// reference keeps a dangling one (RFC 7.6.10).
			for (const w of doc.warnings ?? []) {
				if ((w.ref === undefined) !== (w.refKind === undefined))
					problems.push(`warning ${w.code}: ref without refKind`);
				if (w.ref === undefined || w.code === "UNDEFINED_REFERENCE") continue;
				const registry =
					w.refKind === "cookware"
						? doc.registry.cookware
						: doc.registry.ingredients;
				if (!registry?.[w.ref])
					problems.push(`warning ${w.code}: ${w.refKind} ${w.ref}`);
			}

			expect(problems).toEqual([]);
		});
	}
});

// Exact text (RFC 4.1, 7.6.1): a step of format 2, its elements left out, is
// the source of the step, its elements left out. The marker stands for an
// element on both sides; the blank the author wrote after an element is read
// from the source, a line break inside a step counts as one space. A composed
// case (`mod-*`) is checked in `@gram-lang/modules` on its own sections.
const ELEMENT = "\u0000";

function sourceSteps(source: string): string[] {
	const steps: string[] = [];
	for (const [, node] of objects(getAST(source))) {
		if (node.type !== "Step" || !Array.isArray(node.children)) continue;
		const children = node.children as {
			type: string;
			value?: string;
			loc?: { start: number; end: number };
		}[];
		let text = "";
		for (const [i, child] of children.entries()) {
			if (child.type === "Text") {
				text += child.value ?? "";
				continue;
			}
			text += ELEMENT;
			const next = children[i + 1];
			if (child.loc && next?.loc)
				text += source
					.slice(child.loc.end, next.loc.start)
					.replace(/\s*\n\s*/g, " ");
		}
		steps.push(text);
	}
	return steps;
}

function documentSteps(doc: Compiled2): string[] {
	return doc.sections.flatMap((section) =>
		section.steps.flatMap((item) =>
			item.kind === "step"
				? [
						item.content
							.map((c) => (typeof c === "string" ? c : ELEMENT))
							.join(""),
					]
				: [],
		),
	);
}

// The cases where format 2 does not give the source back, each with why.
// Every other case must match exactly; a case listed here must still differ,
// so that the list shrinks when a limit is lifted.
const GLUED = (c: string) =>
	`the view rule puts a space after an element, before a glued \`${c}\` (RFC 4.1 note; exact blanks in 2.0)`;
const TEXT_EXCEPTIONS: Record<string, string> = {
	"047-temperature-note": GLUED("("),
	"048-preparation-single-line": GLUED("("),
	"049-target-state": GLUED("("),
	"059-sigil-only-name": GLUED("<"),
	"warn-022-relative-not-supported": GLUED(">"),
	"warn-023-ratio-unit-guardrail": GLUED(">"),
	"057-line-break-in-elements":
		"format 1 drops the blank after a block comment, and format 2 follows it (released bug, to fix on main)",
};

describe("format 2 projection: exact text on every conformance case", () => {
	for (const name of cases.filter((n) => !n.startsWith("mod-"))) {
		const input = join(CASES, name, "input.gram");
		if (!existsSync(input)) continue;
		it(name, () => {
			const want = sourceSteps(readFileSync(input, "utf8"));
			const got = documentSteps(toCompiled2(golden(name)));
			expect(got.length).toBe(want.length);
			const blanksOnly = got.every(
				(step, i) => step.replace(/\s+/g, "") === want[i]?.replace(/\s+/g, ""),
			);
			const differing = got.flatMap((step, i) =>
				step === want[i] || step === want[i]?.trim()
					? []
					: [
							`${JSON.stringify(want[i]?.replaceAll(ELEMENT, "|·|"))} -> ${JSON.stringify(step.replaceAll(ELEMENT, "|·|"))}`,
						],
			);
			if (TEXT_EXCEPTIONS[name] === undefined) expect(differing).toEqual([]);
			else {
				// Only blanks differ, and something still does.
				expect(blanksOnly).toBe(true);
				expect(differing.length).toBeGreaterThan(0);
			}
		});
	}
});

// Keys that would repeat an anchor inside `data` (RFC 4.8).
const ANCHOR_KEYS = new Set([
	"item",
	"targetName",
	"id",
	"ref",
	"refKind",
	"usageId",
	"section",
	"cookware",
]);

describe("format 2 projection: the anchors of each warning code", () => {
	const table: Record<string, readonly WarningAnchor2[]> = warningAnchors2;
	for (const name of cases) {
		it(name, () => {
			const v1 = golden(name);
			const doc = toCompiled2(v1);
			const problems: string[] = [];
			const named = (item: string) =>
				[
					...Object.values(v1.registry.ingredients),
					...Object.values(v1.registry.cookware),
				].filter((e) => e.id === item || e.name === item).length;
			for (const [i, w] of (doc.warnings ?? []).entries()) {
				const required = table[w.code];
				if (required === undefined) {
					// A module code: in `@gram-lang/modules`' own table, checked there.
					if (!name.startsWith("mod-"))
						problems.push(`${w.code}: not in the table`);
				} else
					for (const anchor of required)
						if (w[anchor] === undefined)
							problems.push(`${w.code}: no ${anchor}`);
				// About one element of one registry: anchored to it.
				const item = v1.warnings?.[i]?.item;
				if (w.ref === undefined && item != null && named(item) === 1)
					problems.push(`${w.code}: no ref for "${item}"`);
				for (const [k, v] of Object.entries(w.data ?? {})) {
					if (ANCHOR_KEYS.has(k)) problems.push(`${w.code}: data.${k}`);
					if (typeof v === "object") problems.push(`${w.code}: data.${k}`);
				}
			}
			expect(problems).toEqual([]);
		});
	}
});

describe("format 2 projection: warning anchors", () => {
	const anchors = (name: string) =>
		(toCompiled2(golden(name)).warnings ?? []).map(
			({ code, ref, refKind, section, data }) => ({
				code,
				...(ref !== undefined ? { ref, refKind } : {}),
				...(section !== undefined ? { section } : {}),
				...(data?.cookware !== undefined || data?.kind !== undefined
					? { leaked: true }
					: {}),
			}),
		);

	it("points a reference to a raw ingredient at that ingredient", () => {
		expect(anchors("warn-026-reference-to-ingredient")).toEqual([
			{ code: "REFERENCE_TO_INGREDIENT", ref: "flour", refKind: "ingredient" },
		]);
	});

	it("points a composite conflict at the child", () => {
		expect(anchors("warn-030-composite-parent-conflict")).toEqual([
			{
				code: "COMPOSITE_PARENT_CONFLICT",
				ref: "juice",
				refKind: "ingredient",
			},
		]);
	});

	it("points an overlap at the shared cookware, not repeated in data", () => {
		expect(anchors("warn-032-passive-overlap-same-cookware")).toEqual([
			{
				code: "PASSIVE_OVERLAP_SAME_COOKWARE",
				ref: "oven",
				refKind: "cookware",
			},
		]);
	});

	it("points an alias after a blank at its cookware or ingredient", () => {
		expect(anchors("warn-029-alias-after-blank").map((w) => w.refKind)).toEqual(
			["ingredient", "ingredient", "cookware"],
		);
	});

	it("keeps the dangling id of an undefined reference", () => {
		expect(anchors("warn-004-undefined-reference")).toEqual([
			{ code: "UNDEFINED_REFERENCE", ref: "ghost", refKind: "ingredient" },
		]);
	});

	it("points an ambiguous anchor number at its section", () => {
		expect(anchors("warn-019-ambiguous-number")[0]).toEqual({
			code: "AMBIGUOUS_NUMBER",
			section: "s0",
		});
	});

	const refsOf = (source: string) =>
		(toCompiled2(compile(getAST(source))).warnings ?? []).map(
			({ code, ref, refKind }) => [code, ref, refKind],
		);

	it("points a modifier conflict on a cookware at that cookware", () => {
		expect(refsOf("Heat the #-&pan{} with @?*oil{1 tbsp}.\n")).toEqual([
			["INVALID_MODIFIER_COMBINATION", "pan", "cookware"],
			["INVALID_MODIFIER_COMBINATION", "oil", "ingredient"],
		]);
	});

	it("points a number refused or ambiguous on a cookware at that cookware", () => {
		expect(refsOf("Use #pan{1/0} and #pot{1,000}.\n")).toEqual([
			["INVALID_QUANTITY", "pan", "cookware"],
			["AMBIGUOUS_NUMBER", "pot", "cookware"],
		]);
	});

	it("gives an ambiguous number on a timer or a temperature no ref, whatever its name", () => {
		const warnings = (source: string) =>
			(toCompiled2(compile(getAST(source))).warnings ?? []).map(
				({ code, ref, refKind, data }) => [code, ref, refKind, data?.kind],
			);
		expect(warnings("Mix @dough{1 kg}. Rest ~dough{1,000 min}.\n")).toEqual([
			["AMBIGUOUS_NUMBER", undefined, undefined, "timer"],
		]);
		expect(warnings("Add @Timer{1 g}. Rest ~{1,000 min}.\n")).toEqual([
			["AMBIGUOUS_NUMBER", undefined, undefined, "timer"],
		]);
		expect(warnings("Heat #oven{}. Preheat the ^oven{1,000°C}.\n")).toEqual([
			["AMBIGUOUS_NUMBER", undefined, undefined, "temperature"],
		]);
	});

	it("points an ambiguous number at the registry of the element that holds it", () => {
		// `kind` says which, so a name in both registries keeps its `ref`.
		expect(refsOf("Add @pan{1,000 g} to #pan{1,000}.\n")).toEqual([
			["AMBIGUOUS_NUMBER", "pan", "ingredient"],
			["AMBIGUOUS_NUMBER", "pan", "cookware"],
		]);
	});

	it("by design: a name in both registries gives a modifier conflict no ref", () => {
		// Format 1 does not say which registry the element belongs to.
		expect(refsOf("Heat the #-&pan{} with @pan{1}.\n")).toEqual([
			["INVALID_MODIFIER_COMBINATION", undefined, undefined],
		]);
	});
});

// The projection computes the shopping list again from the compiled
// sections: it must be the very list `compile` wrote, or format 2 would
// describe another recipe.
describe("format 2 projection: the shopping list is computed again identically", () => {
	for (const name of cases)
		it(name, () => {
			const result = golden(name);
			const { list } = shoppingWithTrace(result);
			// `compile` drops the null keys of its result last (`cleanObject`).
			const json = JSON.stringify(list, (_k, v) =>
				v === null ? undefined : v,
			);
			expect(JSON.parse(json)).toEqual(result.shopping_list);
		});
});

// `gather.refs` is not in format 1: the projection reads the owners again and
// lays the tasks out again. Each list must have the count format 1 wrote, and
// the schedule must be format 1's.
describe("format 2 projection: gather refs", () => {
	type V1Item = { kind: string; count?: number };
	const counts = (items: V1Item[] = []) =>
		items.map((i) => (i.kind === "gather" ? i.count : -1));
	const lengths = (items: { kind: string; refs?: string[] }[] = []) =>
		items.map((i) => (i.kind === "gather" ? i.refs?.length : -1));

	for (const name of cases)
		it(name, () => {
			const v1 = golden(name);
			const doc = toCompiled2(v1);
			const registry = {
				ingredient: doc.registry.ingredients,
				cookware: doc.registry.cookware ?? {},
			};
			const problems: string[] = [];
			v1.tasks?.tasks.forEach((task, i) => {
				const out = doc.tasks?.[i];
				if (task.kind !== "prep" || out?.kind !== "prep") return;
				expect(lengths(out.items)).toEqual(counts(task.items));
				for (const item of out.items)
					if (item.kind === "gather") {
						if (new Set(item.refs).size !== item.refs.length)
							problems.push(`${out.id}: a ref twice`);
						for (const ref of item.refs)
							if (!(ref in registry[item.of]))
								problems.push(`${out.id}: ${ref} not in the registry`);
					}
			});
			const blocks = doc.schedule?.blocks ?? [];
			const service = Math.round((v1.schedule?.totalTime ?? 0) * 60);
			expect(blocks.map((b) => [b.task, b.start, b.end])).toEqual(
				(v1.schedule?.blocks ?? []).map((b) => [
					b.task,
					Math.round(b.start * 60) - service,
					Math.round(b.end * 60) - service,
				]),
			);
			v1.schedule?.blocks.forEach((b, k) => {
				if (b.kind === "prep" && b.items)
					expect(lengths(blocks[k]?.items)).toEqual(counts(b.items));
			});
			expect(problems).toEqual([]);
		});
});

// RFC 2.3: a `Compiled2` holds all a replan needs. `layout2` on the
// document must give what format 1's graph gives, on every option, and
// give back the document's own schedule on its own options.
describe("format 2 replan: layout2 on the document", () => {
	const withoutRefs = (value: unknown) =>
		JSON.parse(JSON.stringify(value, (k, v) => (k === "refs" ? undefined : v)));

	for (const name of cases)
		it(name, () => {
			const v1 = golden(name);
			const doc = toCompiled2(v1);
			if (!v1.schedule) {
				expect(doc.schedule).toBeUndefined();
				return;
			}
			const ids = doc.sections.map((s) => s.id);
			const own = layout2(doc, {
				miseEnPlace: v1.schedule.miseEnPlace,
				rests: v1.schedule.rests,
			});
			expect(own.schedule).toEqual(doc.schedule!);
			for (const miseEnPlace of MISE_EN_PLACE_MODES)
				for (const rests of REST_CHOICES) {
					const options = { miseEnPlace, rests };
					const expected = layout(v1.tasks, options);
					const got = layout2(doc, options);
					expect(withoutRefs(got.schedule)).toEqual(
						withoutRefs(toSchedule2(expected.schedule, ids)),
					);
					expect(got.diagnostics.map((d) => [d.code, d.section])).toEqual(
						expected.diagnostics.map((d) => [d.code, ids[d.section]]),
					);
				}
		});
});

describe("format 2 projection: a refused number is kept as written (RFC 4.4)", () => {
	const amounts = (step: string) =>
		toCompiled2(
			compile(getAST(`## S\n\n${step}\n`)),
		).sections[0]?.steps?.[0]?.content.flatMap((t) =>
			typeof t === "string"
				? []
				: [
						t.kind === "ingredient" && t.composite
							? t.composite.amount
							: "amount" in t
								? t.amount
								: undefined,
					],
		);

	it("as text, with its unit, on every element", () => {
		expect(amounts("Add @flour{1/0 g}.")).toEqual([
			{ kind: "text", text: "1/0 g" },
		]);
		expect(amounts("Use #pan{1/0}.")).toEqual([{ kind: "text", text: "1/0" }]);
		expect(amounts("Heat ^{1/0-200 °C}.")).toEqual([
			{ kind: "text", text: "1/0-200 °C" },
		]);
		expect(amounts("Add @yolk{20 g}<@egg{1/0}.")).toEqual([
			{ kind: "text", text: "1/0" },
		]);
	});

	it("as text, with the whole quantity, on a share or a ratio (no formula)", () => {
		expect(
			amounts(
				"Add @flour{100 g}, @salt{1/0% @&flour}, @yeast{2 / 1/0 g @&flour} and @yolk{20 g}<@egg{1/0% @&flour}.",
			)?.slice(1),
		).toEqual([
			{ kind: "text", text: "1/0% @&flour" },
			{ kind: "text", text: "2 / 1/0 g @&flour" },
			{ kind: "text", text: "1/0% @&flour" },
		]);
		const salt = toCompiled2(
			compile(getAST("## S\n\nAdd @flour{100 g}, @salt{1/0% @&flour}.\n")),
		).sections[0]?.steps?.[0]?.content.filter((t) => typeof t !== "string")[1];
		expect(salt).not.toHaveProperty("formula");
	});

	it("leaves a composite parent written with a refused number not implicit", () => {
		const step = toCompiled2(
			compile(getAST("## S\n\nAdd @yolk{20 g}<@egg{1/0}.\n")),
		).sections[0]?.steps?.[0]?.content.find((t) => typeof t !== "string");
		expect(step?.kind === "ingredient" && step.composite?.implicit).toBeFalsy();
	});

	it("puts a refused term of a sum back in its place, and drops the total", () => {
		expect(amounts("Add @flour{1 cup + 1/0 tbsp - 1/0}.")).toEqual([
			{
				kind: "compound",
				parts: [
					{ amount: { kind: "single", value: 1, unit: "cup" } },
					{ amount: { kind: "text", text: "1/0 tbsp" } },
					{ amount: { kind: "text", text: "1/0" }, minus: true },
				],
			},
		]);
	});
});

describe("format 2 projection: shopping list amounts", () => {
	it("a line from one mention keeps its fraction", () => {
		const [entry] =
			toCompiled2(golden("023-composite-bare-child")).shoppingList ?? [];
		expect(entry?.kind === "composite" && entry.amount).toEqual({
			kind: "fraction",
			num: 1,
			den: 2,
			value: 0.5,
		});
	});
});

describe("format 2 projection: meta", () => {
	const source = (keys: typeof FRONTMATTER_KEYS) =>
		`---\n${keys.map((k) => k.example).join("\n")}\n---\n\nMix.\n`;

	it("types exactly the canonical frontmatter keys", () => {
		const { meta } = toCompiled2(
			compile(getAST(source(canonicalFrontmatterKeys()))),
		);
		const { custom, ...typed } = meta;
		expect(custom).toBeUndefined();
		expect(Object.keys(typed).sort()).toEqual(
			canonicalFrontmatterKeys()
				.map((k) => k.key)
				.sort(),
		);
	});

	it("keeps a deprecated key in custom, as written", () => {
		const deprecated = FRONTMATTER_KEYS.filter((k) => k.deprecated);
		expect(deprecated.length).toBeGreaterThan(0);
		const { meta } = toCompiled2(compile(getAST(source(deprecated))));
		expect(Object.keys(meta).sort()).toEqual(["custom"]);
		expect(Object.keys(meta.custom ?? {}).sort()).toEqual(
			deprecated.map((k) => k.key).sort(),
		);
	});

	it("keeps a canonical key in custom exactly when INVALID_FRONTMATTER_VALUE names it", () => {
		const fm = [
			"title: [A, B]",
			"portions: 6 à 7",
			"densities: [flour:0.55, milk]",
			"language: fr",
			"tags: dessert",
			"date: [2026-01-01, 2026-02-01]",
		].join("\n");
		const compiled = compile(getAST(`---\n${fm}\n---\n\nMix.\n`));
		const { meta, warnings } = toCompiled2(compiled);
		const warned = warnings
			.filter((w) => w.code === "INVALID_FRONTMATTER_VALUE")
			.map((w) => w.data?.key);
		expect(Object.keys(meta.custom ?? {}).sort()).toEqual(
			["date", "densities", "portions", "title"].sort(),
		);
		expect([...warned].sort()).toEqual(Object.keys(meta.custom ?? {}).sort());
		expect(meta.custom?.portions).toBe("6 à 7");
	});
});

describe("format 2 projection: three cases in full", () => {
	it("Neapolitan pizza (percentages, tracks, retro-planning)", () => {
		const src = readFileSync(
			join(
				import.meta.dir,
				"..",
				"..",
				"docs",
				"public",
				"examples",
				"pizza.gram",
			),
			"utf8",
		);
		const { generator, ...doc } = toCompiled2(compile(getAST(src)));
		expect(generator).toMatch(/^@gram-lang\/kitchen@/);
		expect(doc).toMatchSnapshot();
	});

	for (const name of ["051-ratio-with-unit", "044-quantity-compound"])
		it(name, () => {
			expect(toCompiled2(golden(name))).toMatchSnapshot();
		});
});

describe("format 2 projection: blanks after an element", () => {
	// A step's content with each element as `[kind]`, so the blanks show.
	const read = (src: string) => {
		const doc = toCompiled2(compile(getAST(src)));
		const step = doc.sections[0]?.steps[0];
		if (step?.kind !== "step") throw new Error("no step");
		return step.content
			.map((c) => (typeof c === "string" ? c : `[${c.kind}]`))
			.join("|");
	};

	it("puts a space between an element and the next word", () => {
		expect(read("Mix @flour{500%g} with @water{300%g}.\n")).toBe(
			"Mix |[ingredient]| with |[ingredient]|.",
		);
	});

	it("puts none before punctuation", () => {
		expect(read("Add @salt{}, then @sugar{}; stir (@milk{}).\n")).toBe(
			"Add |[ingredient]|, then |[ingredient]|; stir (|[ingredient]|).",
		);
	});

	it("puts a string of one space between two elements", () => {
		expect(read("Rest @dough ~{1%h}.\n")).toBe(
			"Rest |[ingredient]| |[timer]|.",
		);
	});

	it("puts none before a comment", () => {
		expect(read("Add @salt{} // to taste\n")).toBe(
			"Add |[ingredient]|[comment]",
		);
	});

	// by design: the rule does not know what was written (2.0 carries the
	// blanks as written, RFC format 2 §7.6.1).
	it("by design: the known limits of the rule", () => {
		expect(read("Add @egg{}s.\n")).toBe("Add |[ingredient]| s.");
		expect(read("Rest @dough{}~{1%h}.\n")).toBe(
			"Rest |[ingredient]| |[timer]|.",
		);
		expect(read("Add @salt{} , then stir.\n")).toBe(
			"Add |[ingredient]|, then stir.",
		);
		expect(read("Add @salt{}   and stir.\n")).toBe(
			"Add |[ingredient]| and stir.",
		);
	});
});

describe("compile2: the experimental entry point", () => {
	const source =
		"---\ntitle: Toast\n---\n\nToast @bread{2 slices} for 3 minutes.\n";

	it("is compile() then toCompiled2()", () => {
		const ast = getAST(source);
		expect(compile2(ast)).toEqual(toCompiled2(compile(ast)));
	});

	it("passes its options to compile()", () => {
		const ast = getAST(source);
		expect(compile2(ast, { scaleFactor: 2 })).toEqual(
			toCompiled2(compile(ast, { scaleFactor: 2 })),
		);
		expect(compile2(ast, { scaleFactor: 2 })).not.toEqual(compile2(ast));
	});
});
