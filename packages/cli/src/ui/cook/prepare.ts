import type {
	CompilationResult,
	ProcessedTimer,
	RestChoice,
} from "@gram-lang/kitchen";
import { aggregateSectionIngredients } from "@gram-lang/kitchen";
import { isMetricMassUnit } from "@gram-lang/i18n";
import { formatDecimalToFraction, formatRelative } from "@gram-lang/renderer";
import { splitDuration } from "../../core/format";
import { passiveTimers } from "../../core/schedule";
import type { RecipeData, FlatStep, CookTimer } from "./types";

// Shared quantity formatter: preserves fraction text ('1/2', '2/3') and adds space before unit
/**
 * A quantity as the recipe view writes it: `1 3/4 cup`, `1/2 tsp`, `1.5 kg`
 * (`formatDecimalToFraction`). In English, as the rest of `gram cook`.
 */
export function fmtQty(item: { qty?: any; unit?: string | null }): string {
	if (item.qty == null) return "";
	const q = item.qty;
	let display: string;
	if (typeof q === "number") {
		display = formatDecimalToFraction(q, item.unit ?? undefined);
	} else if (typeof q === "object" && q !== null) {
		// A share or a ratio not resolved: written as such (`70% of flour`).
		display =
			formatRelative(q) ?? q.text ?? (q.value != null ? String(q.value) : "");
	} else {
		display = String(q);
	}
	const unit = item.unit ?? "";
	return unit ? ` ${display} ${unit}` : ` ${display}`;
}

export function fmtCountdown(remainingMs: number): string {
	const { h, m, s } = splitDuration(Math.ceil(remainingMs / 1000));
	if (h > 0)
		return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
	return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// Returns true when showing ≈ mass is useful (unit is not already a metric mass unit)
export function shouldShowMass(unit?: string | null): boolean {
	return !isMetricMassUnit(unit);
}

/**
 * A mass in a step or the mise en place: what you weigh, so in grams even
 * past 1000 (1500 g), as a scale shows it and as the recipe view writes it.
 */
export function fmtMass(g: number): string {
	if (g >= 10) return `${Math.round(g)} g`;
	return `${+g.toFixed(1)} g`;
}

/**
 * A compiled timer's length: the minutes the schedule counts (the middle of
 * a range), whatever the writing. A refused timer has none, and runs no clock.
 */
function timerToMs(timer: ProcessedTimer): number {
	return (timer.minutes ?? 0) * 60_000;
}

function extractTimers(
	compiled: CompilationResult,
	step: any,
	sectionIdx: number,
	stepIdx: number,
	// The step's index in `sections[].steps` (comments included), which is
	// what the schedule blocks use — `stepIdx` counts only the cook's steps.
	sourceStepIdx: number,
	rests?: RestChoice,
): CookTimer[] {
	const timers: CookTimer[] = [];
	const seen = new Set<string>();

	// 1. background timers (async, ~_name{}) — read from the schedule blocks
	passiveTimers(compiled, sectionIdx, sourceStepIdx, rests).forEach((t, i) => {
		const id = `${sectionIdx}-${stepIdx}-bg-${i}`;
		const name = t.name ?? `Timer step ${stepIdx + 1}`;
		if (!seen.has(name)) {
			seen.add(name);
			timers.push({ id, name, durationMs: t.duration * 60 * 1000 });
		}
	});

	// 2. inline timer tokens in content (~name{})
	if (Array.isArray(step.content)) {
		step.content.forEach((token: any, i: number) => {
			if (token?.type !== "timer") return;
			// Skip passive timers already captured above (isPassive flag)
			if (token.isPassive) return;
			const name = token.name ?? `Timer step ${stepIdx + 1}`;
			if (seen.has(name)) return;
			seen.add(name);
			const id = `${sectionIdx}-${stepIdx}-inline-${i}`;
			timers.push({ id, name, durationMs: timerToMs(token) });
		});
	}

	// A timer is an estimate: when it rings, the step's target states say
	// whether it is done.
	const checks = stepTargetStates(step).map((c) => c.state);
	return timers
		.filter((t) => t.durationMs > 0)
		.map((t) => (checks.length > 0 ? { ...t, checks } : t));
}

/** The target states of a step (`={ribbon stage}(note)`), in their order. Since 1.5.0. */
export function stepTargetStates(
	step: any,
): { state: string; note?: string }[] {
	return (step?.content ?? []).filter((t: any) => t?.type === "checkpoint");
}

export function prepareRecipeData(
	compiled: CompilationResult,
	massMap: Record<string, number> = {},
	/** How long a rest written as a range lasts. Default shortest. */
	rests?: RestChoice,
): RecipeData {
	const steps: FlatStep[] = [];
	let globalIndex = 0;

	compiled.sections.forEach((section, sectionIdx) => {
		const sectionSteps = (section.steps ?? []).filter(
			(s: any) => s.type === "step",
		);
		sectionSteps.forEach((step: any, localIdx: number) => {
			steps.push({
				globalIndex,
				sectionIndex: sectionIdx,
				sectionTitle: section.title ?? null,
				isFirstOfSection: localIdx === 0,
				// aggregateSectionIngredients() leaves `.name` unset for ordinary
				// ingredients (createCleanUsage() never populates it) — resolve the
				// display name from the registry here.
				sectionIngredients: aggregateSectionIngredients(
					section.ingredients ?? [],
				).map((ing) => ({
					...ing,
					name:
						compiled.registry.ingredients[ing.id]?.name ?? ing.name ?? ing.id,
				})),
				sectionCookware: section.cookware ?? [],
				step,
				timers: extractTimers(
					compiled,
					step,
					sectionIdx,
					globalIndex,
					(section.steps ?? []).indexOf(step),
					rests,
				),
			});
			globalIndex++;
		});
	});

	return {
		title: compiled.title ?? null,
		shoppingList: compiled.shopping_list ?? [],
		steps,
		registry: compiled.registry,
		massMap,
	};
}
