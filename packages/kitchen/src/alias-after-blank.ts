import {
	ASTNodeType,
	getAST,
	type CookwareAST,
	type IngredientAST,
	type StepAST,
	type TextAST,
} from "@gram-lang/parser";
import { pushWarning, type Warning, WarningCode } from "./warnings";

/**
 * What follows a bare name when an alias was written after a blank:
 * the rest of a multi-word name (`white wine`, possibly empty), the colon,
 * at least one blank, the alias, then the braces. Neither part may hold a
 * sigil, a brace or a line break, so `@salt: then add @pepper{1 g}` and
 * `#pan: then add oil.` (no braces) are left alone. The rest of the name
 * holds no colon either, so the first colon followed by a blank ends it;
 * the alias may hold more (`@salt: fine: grey{2 g}`, #466).
 */
const TAIL =
	/^([^@#~^&{}:\n]*?)[ \t]*:[ \t]+([^@#~^&{}\n]+?)[ \t]*(\{[^}\n]*\})/;

/** A name the parser closed early: no quantity, alias, preparation or composite. */
function isBare(node: IngredientAST | CookwareAST): boolean {
	if (node.alias || node.preparation) return false;
	if (node.type === ASTNodeType.Ingredient) {
		const ingredient = node as IngredientAST;
		return ingredient.quantity === null && !ingredient.composite;
	}
	// A bare `#pan` still carries an empty quantity, with no `value` at all;
	// `#pan{}` has `value: null` and is not bare.
	const { quantity } = node as CookwareAST;
	return !quantity || !("value" in quantity);
}

/**
 * Whether `suggestion` reads as one ingredient (or cookware) named `name`
 * with the alias `alias`, so a fix is only offered when it is safe to apply.
 * An alias stops at the next colon, so one holding a colon never glues
 * (#466): the slip is still flagged, with no suggestion. Braces holding no valid quantity (`{👩‍🍳2 g}`) were a parse
 * error once glued; since 1.8.0 they are kept as written (#385).
 */
function gluesCleanly(
	suggestion: string,
	type: ASTNodeType,
	name: string,
	alias: string,
): boolean {
	try {
		const step = getAST(`${suggestion}\n`).children[0] as StepAST | undefined;
		const node = step?.children[0] as IngredientAST | CookwareAST | undefined;
		return (
			step?.children.length === 1 &&
			node?.type === type &&
			node.name === name &&
			node.alias === alias
		);
	} catch {
		return false;
	}
}

/**
 * Flags `@salt: fine{2 g}`: since 1.6.0 an alias is glued to the colon, so a
 * blank after it closes the name. The parser reads the bare ingredient
 * `salt` and then text, and the quantity is lost with no error. The step's
 * meaning is left as written: the warning only makes the slip visible, and
 * a tool glues the alias back (`@salt:fine{2 g}`).
 */
export function warnAliasesAfterBlank(
	children: StepAST["children"],
	target: Warning[] | { warnings: Warning[] },
): void {
	for (let i = 0; i + 1 < children.length; i++) {
		const node = children[i];
		const next = children[i + 1];
		if (
			(node?.type !== ASTNodeType.Ingredient &&
				node?.type !== ASTNodeType.Cookware) ||
			next?.type !== ASTNodeType.Text
		)
			continue;
		const named = node as IngredientAST | CookwareAST;
		const text = next as TextAST;
		// The parser drops the blanks after a bare name from the AST: the
		// text starts after them. A line break leaves a text node of its
		// own, with no location, so it never gets here.
		if (!named.loc || !text.loc || text.loc.start < named.loc.end) continue;
		if (!isBare(named)) continue;
		const match = TAIL.exec(text.value);
		if (!match) continue;
		const [whole, rest = "", alias = "", braces = ""] = match;
		// Glued to the name (`@salt,pepper: x{}`), the text was never part of it.
		if (rest && text.loc.start === named.loc.end) continue;
		const sigil = named.type === ASTNodeType.Ingredient ? "@" : "#";
		const prefix = `${sigil}${named.modifiers.join("")}`;
		const name = rest ? `${named.name} ${rest.trim()}` : named.name;
		const shown = alias.trim();
		const suggestion = `${prefix}${name}:${shown}${braces}`;
		const safe = gluesCleanly(suggestion, named.type, name, shown);
		pushWarning(target, WarningCode.ALIAS_AFTER_BLANK, {
			item: named.name,
			name,
			alias: shown,
			quantity: braces,
			kind: named.type === ASTNodeType.Ingredient ? "ingredient" : "cookware",
			written: `${prefix}${name}: ${shown}${braces}`,
			...(safe ? { suggestion } : {}),
			loc: { ...named.loc, end: text.loc.start + whole.length },
		});
	}
}
