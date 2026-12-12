/**
 * Walkers over a recipe's own AST: its intermediates, references,
 * ingredients, timers and the targets of its shares and ratios. Moved from
 * the language server, which reads them from here with the lint rules.
 *
 * @experimental Part of `@gram-lang/modules/lint`, whose shape may still
 * change in a minor release.
 */
import {
	type RecipeAST,
	type SectionAST,
	type StepAST,
	type IntermediateDecl,
	type ReferenceAST,
	type IngredientAST,
	type TimerAST,
	type TemperatureAST,
	isIntermediateDecl,
	isTemperature,
	isTimer,
	isReference,
	isIngredient,
	isAlternative,
	isStep,
	isSection,
	isRatioQuantity,
	isRelativeQuantity,
} from "@gram-lang/parser";

export interface IntermediateDeclWithSection {
	decl: IntermediateDecl;
	section: SectionAST;
	step: StepAST | null;
}

// `RecipeAST.children` isn't always `SectionAST[]` — the grammar's
// implicit-content path (no `## Section`
// header anywhere) and the leading-blocks-before-the-first-header case
// (`Content_explicit`'s optional leading `Block*`) both place `Step`/
// `Comment` nodes directly under `Recipe`. The 3 walkers below used to
// assume every top-level child was a section and read `.children`/
// `.intermediateDecl` off it unconditionally — silently wrong (returned
// nothing) for a bare top-level Step, and a runtime crash for a bare
// top-level Comment (`.children` doesn't exist on `CommentAST`, so
// `for (const block of section.children)` threw).
//
// Per-step intermediate declarations (`->&name{}` written inline in a step)
// on a bare top-level step, with no enclosing Section, are not reachable
// through this walker — `IntermediateDeclWithSection.section` is
// non-nullable, and there is no section to attach; this is an accepted gap
// for the exotic "headerless recipe with an inline intermediate decl" case.

function* iterSectionSteps(
	ast: RecipeAST,
): Generator<{ section: SectionAST; step: StepAST }> {
	for (const section of ast.children) {
		if (!isSection(section)) continue;
		for (const block of section.children) {
			if (isStep(block)) yield { section, step: block };
		}
	}
}

// Unlike iterSectionSteps, also yields a bare top-level step (no enclosing
// Section) — correct for collectReferences/collectIngredients, which don't
// need a section to attach to, unlike IntermediateDeclWithSection.
export function* iterAllSteps(ast: RecipeAST): Generator<StepAST> {
	for (const child of ast.children) {
		if (isSection(child)) {
			for (const block of child.children) {
				if (isStep(block)) yield block;
			}
		} else if (isStep(child)) {
			yield child;
		}
	}
}

export function collectIntermediates(
	ast: RecipeAST,
): IntermediateDeclWithSection[] {
	const results: IntermediateDeclWithSection[] = [];
	for (const child of ast.children) {
		if (isSection(child) && child.intermediateDecl) {
			results.push({
				decl: child.intermediateDecl,
				section: child,
				step: null,
			});
		}
	}
	for (const { section, step } of iterSectionSteps(ast)) {
		for (const child of step.children) {
			if (isIntermediateDecl(child)) {
				results.push({ decl: child, section, step });
			}
		}
	}
	return results;
}

export function collectReferences(ast: RecipeAST): ReferenceAST[] {
	const refs: ReferenceAST[] = [];
	for (const step of iterAllSteps(ast)) {
		for (const child of step.children) {
			if (isReference(child)) {
				refs.push(child);
			}
		}
	}
	return refs;
}

// Returns the raw source text of a step, preserving ingredients, cookware, etc.
export function getStepSourceText(step: StepAST, documentText: string): string {
	if (!step.loc) return "";
	return documentText.slice(step.loc.start, step.loc.end).trim();
}

export function collectIngredients(ast: RecipeAST): IngredientAST[] {
	const results: IngredientAST[] = [];
	for (const step of iterAllSteps(ast)) {
		for (const child of step.children) {
			if (isIngredient(child)) {
				results.push(child);
			} else if (isAlternative(child)) {
				for (const opt of child.options) {
					if (isIngredient(opt)) results.push(opt);
				}
			}
		}
	}
	return results;
}

type StepChild = StepAST["children"][number];

/** Every child of every step of the recipe that `guard` keeps, in order. */
export function collectStepChildren<T extends StepChild>(
	ast: RecipeAST,
	guard: (child: StepChild) => child is T,
): T[] {
	const results: T[] = [];
	for (const step of iterAllSteps(ast)) {
		for (const child of step.children) if (guard(child)) results.push(child);
	}
	return results;
}

export function collectTimers(ast: RecipeAST): TimerAST[] {
	return collectStepChildren(ast, isTimer);
}

/** Every temperature of the steps (`^{180°C}`), in order. Since 1.7.0. */
export function collectTemperatures(ast: RecipeAST): TemperatureAST[] {
	return collectStepChildren(ast, isTemperature);
}

/** The target of a share or a ratio (`50% &dough`, `2 g / 100 g &dough`), where its name is written. */
export interface RelativeTarget {
	name: string;
	referenceType: "variable" | "ingredient";
	/** The name alone, after its sigil. */
	start: number;
	end: number;
}

/**
 * Every target of a share or a ratio, on an ingredient (an alternative's
 * options included), a reference or a timer, with the exact place of its
 * name in `text` so a rename touches the name only.
 */
export function collectRelativeTargets(
	ast: RecipeAST,
	text: string,
): RelativeTarget[] {
	const results: RelativeTarget[] = [];
	const add = (quantity: unknown) => {
		const q = quantity as Parameters<typeof isRatioQuantity>[0];
		if (!(isRelativeQuantity(q) || isRatioQuantity(q)) || !q.loc) return;
		// The target ends what is written: its name is the last one there.
		const at = text.slice(q.loc.start, q.loc.end).lastIndexOf(q.target);
		if (at < 0) return;
		const start = q.loc.start + at;
		results.push({
			name: q.target,
			referenceType: q.referenceType,
			start,
			end: start + q.target.length,
		});
	};
	for (const step of iterAllSteps(ast)) {
		for (const child of step.children) {
			if (isIngredient(child) || isReference(child) || isTimer(child)) {
				add(child.quantity);
			} else if (isAlternative(child)) {
				for (const opt of child.options)
					if (isIngredient(opt)) add(opt.quantity);
			}
		}
	}
	return results;
}

export function findNameAtOffset(
	ast: RecipeAST,
	offset: number,
	text?: string,
): { name: string; kind: "decl" | "ref" } | null {
	const refs = collectReferences(ast);
	const ref = refs.find(
		(r) => r.loc && r.loc.start <= offset && offset <= r.loc.end,
	);
	if (ref) return { name: ref.name, kind: "ref" };

	// An intermediate named as the target of a share or a ratio.
	const target = text
		? collectRelativeTargets(ast, text).find(
				(t) =>
					t.referenceType === "variable" &&
					t.start <= offset &&
					offset <= t.end,
			)
		: undefined;
	if (target) return { name: target.name, kind: "ref" };

	const decls = collectIntermediates(ast);
	const decl = decls.find(
		(d) => d.decl.loc && d.decl.loc.start <= offset && offset <= d.decl.loc.end,
	);
	if (decl) return { name: decl.decl.name, kind: "decl" };

	return null;
}
