import { ASTNodeType, type StepAST, type TextAST } from "@gram-lang/parser";
import { cleanRegistryName } from "./registry";

type StepChild = StepAST["children"][number];

const trailingPunctuation = (item: StepChild): string => {
	if (
		item.type !== ASTNodeType.Ingredient &&
		item.type !== ASTNodeType.Cookware &&
		item.type !== ASTNodeType.Reference
	)
		return "";
	const name = item.name.trim();
	return name.slice(cleanRegistryName(name).length);
};

/**
 * Puts back into the step text the punctuation that the registry drops from
 * a braced name: `Mix @red berries.{} with sugar.` reads "Mix red berries.
 * with sugar.", not "Mix red berries with sugar." (#465). The parser has
 * already swallowed the space after the token, so the locations tell whether
 * there was one. Returns a new list; `children` is left as parsed.
 */
export function withNamePunctuation(children: StepChild[]): StepChild[] {
	const out: StepChild[] = [];
	for (let i = 0; i < children.length; i++) {
		const item = children[i] as StepChild;
		out.push(item);
		const punctuation = trailingPunctuation(item);
		if (!punctuation) continue;
		const next = children[i + 1];
		const spaced =
			next?.loc && item.loc ? next.loc.start > item.loc.end : false;
		const text: TextAST = {
			type: ASTNodeType.Text,
			value: punctuation + (spaced ? " " : ""),
			loc: item.loc
				? { ...item.loc, start: item.loc.end, end: item.loc.end }
				: undefined,
		};
		if (next?.type === ASTNodeType.Text) {
			text.value += next.value;
			if (text.loc && next.loc) text.loc.end = next.loc.end;
			i++;
		}
		out.push(text);
	}
	return out;
}
