import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { renderToString } from "ink";
import { prepareRecipeData } from "../src/ui/cook/prepare";
import StepView from "../src/ui/cook/StepView";

const ANSI = /\x1b\[[0-9;]*m/g;

/** The ingredients (`•`) and cookware (`○`) `gram cook` lists for a step. */
function listed(
	source: string,
	lang?: string,
): { ingredients: string[]; cookware: string[]; text: string } {
	const recipe = prepareRecipeData(compile(getAST(source)));
	const out = renderToString(
		<StepView
			flatStep={recipe.steps[0]!}
			stepIndex={0}
			totalSteps={recipe.steps.length}
			title="Sauce"
			activeTimers={[]}
			tick={0}
			quitConfirm={false}
			timerSelect={false}
			timerSelectIndex={0}
			registry={recipe.registry}
			massMap={{}}
			width={50}
			lang={lang}
		/>,
		{ columns: 50 },
	).replace(ANSI, "");
	const lines = out.split("\n").map((l) => l.trim());
	return {
		ingredients: lines.filter((l) => l.startsWith("• ")),
		cookware: lines.filter((l) => l.startsWith("○ ")),
		text: lines.join(" "),
	};
}

describe("gram cook: the mentions of a step", () => {
	it("tells an ingredient from cookware sharing its id", () => {
		const { ingredients, cookware } = listed(
			"## Sauce\n\n[Heat] #pan, then add @pan{1}.\n",
		);
		expect(ingredients).toEqual(["• pan 1"]);
		expect(cookware).toEqual(["○ pan"]);
	});

	it("lists a group of cookware with the cookware", () => {
		const { ingredients, cookware } = listed(
			"## Sauce\n\n[Heat] @butter{10 g} in #pan|#skillet.\n",
		);
		expect(ingredients).toHaveLength(1);
		expect(cookware).toHaveLength(1);
	});

	it("names a group by its options, in the lists and the instruction", () => {
		const source = "## Sauce\n\n[Heat] @butter|@oil{1} in #pan|#skillet.\n";
		const { ingredients, cookware, text } = listed(source);
		expect(ingredients).toEqual(["• butter or oil 1"]);
		expect(cookware).toEqual(["○ pan or skillet"]);
		expect(text).toContain("butter or oil in pan or skillet.");
		expect(text).not.toContain("alternative");
		const fr = listed(source, "fr");
		expect(fr.ingredients).toEqual(["• butter ou oil 1"]);
		expect(fr.cookware).toEqual(["○ pan ou skillet"]);
	});

	it("leaves a declaration out", () => {
		const { ingredients } = listed(
			"## Sauce\n\n[Mix] @flour{100 g} ->&roux.\n",
		);
		expect(ingredients).toHaveLength(1);
	});
});
