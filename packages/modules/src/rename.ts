import {
	ASTNodeType,
	type SectionAST,
	type StepAST,
	type ImportBinding,
} from "@gram-lang/parser";
import { slugify } from "@gram-lang/kitchen";
import type { ExportInfo } from "./exports";

/**
 * Every intermediate name declared anywhere in a (already grouped) section
 * tree — both the section's own `->&` and any step-level one nested in its
 * steps. Used to find the "private and unbound-public" set that Phase C.2
 * needs to prefix: everything that isn't one of this import's own bound
 * names. Also reused by `compose.ts` to tell an unresolved `@use` binding
 * apart from a plain typo: a name declared here but absent from
 * `computeExports` exists in the module but was never re-exported.
 */
export function collectIntermediateNames(sections: SectionAST[]): Set<string> {
	const names = new Set<string>();
	sections.forEach((section) => {
		if (section.intermediateDecl) names.add(section.intermediateDecl.name);
		section.children.forEach((child) => {
			if (child.type !== ASTNodeType.Step) return;
			(child as StepAST).children.forEach((c) => {
				if (c.type === ASTNodeType.IntermediateDecl) names.add(c.name);
			});
		});
	});
	return names;
}

/**
 * The rewrite table plus the set of names that were *scope-qualified* (as
 * opposed to bound to a host-chosen local name). Only qualified names get a
 * `displayName`: the qualified string is an internal identity, never
 * something a reader should see.
 */
export type RenameTable = Map<string, string> & { scoped: Set<string> };

/**
 * Builds the name → name rewrite table for one `@use` splice (Phase C.2):
 * a bound export (the module's own `->&x` matched by one of this import's
 * bindings) is renamed directly to the host's chosen local name; every
 * other intermediate — private (step-level) or public but not bound by
 * *this* import — is prefixed with the first binding's local name, joined
 * by `$` (a separator that never appears in a real ingredient/intermediate
 * name, since `slugify` collapses it away before it could ever collide with
 * one — see the post-slugify collision check in `checkRenameCollisions`,
 * the actual safety net).
 */
export function buildRenameTable(
	sections: SectionAST[],
	exports: Map<string, ExportInfo>,
	bindings: ImportBinding[],
): RenameTable {
	const table = Object.assign(new Map<string, string>(), {
		scoped: new Set<string>(),
	});
	const prefix = bindings[0]?.local ?? "module";

	for (const binding of bindings) {
		const info = exports.get(binding.exported);
		if (!info) continue; // unresolved binding — caller raises MODULE_EXPORT_NOT_FOUND
		table.set(info.name, binding.local);
	}

	collectIntermediateNames(sections).forEach((name) => {
		if (table.has(name)) return;
		table.set(name, `${prefix}$${name}`);
		table.scoped.add(name);
	});

	return table;
}

/**
 * Rewrites every intermediate name in a (structurally cloned) section tree
 * according to `table`. Touches exactly the four places an intermediate
 * name can appear (Phase C.2): a section's own `->&` declaration, a
 * step-level `->&` declaration, a `&name` reference, and the target of a
 * quantity taken from an intermediate (`50% &name`, `2 g / 100 g &name`,
 * `~{30 min / 1 kg &name}`), on an ingredient, a reference or a timer. Never touches ingredient
 * (`@name`) or cookware (`#name`) names — those stay global on purpose
 * (Phase C.1).
 */
/**
 * If `quantity` takes its amount from an intermediate (`50% &dough`,
 * `2 g / 100 g &dough`, `~{30 min / 1 kg &dough}`), renames its target in
 * place per `rename`. An ingredient target (`@&flour`) stays global.
 */
function renameRelativeTarget(
	quantity:
		| {
				type: string;
				referenceType?: string;
				target?: string;
				targetDisplayName?: string;
		  }
		| null
		| undefined,
	rename: (name: string) => string,
	scoped?: ReadonlySet<string>,
): void {
	if (
		quantity &&
		(quantity.type === ASTNodeType.RelativeQuantity ||
			quantity.type === ASTNodeType.RatioQuantity) &&
		quantity.referenceType === "variable" &&
		quantity.target !== undefined
	) {
		// As for a name (`rename` in `applyRename`): a scoped target keeps
		// what its author wrote for the reader, the innermost across splices.
		if (scoped?.has(quantity.target)) {
			quantity.targetDisplayName ??= quantity.target;
		} else if (rename(quantity.target) !== quantity.target) {
			delete quantity.targetDisplayName;
		}
		quantity.target = rename(quantity.target);
	}
}

/**
 * Renames a module's sections to the importer's bindings. Works on a clone
 * unless `inPlace`, for a caller that already owns a private copy.
 */
export function applyRename(
	sections: SectionAST[],
	table: Map<string, string> & { scoped?: ReadonlySet<string> },
	{ inPlace = false }: { inPlace?: boolean } = {},
): SectionAST[] {
	const cloned = inPlace ? sections : structuredClone(sections);

	// Renames `node.name` and keeps `displayName` (what the author wrote) in
	// step with it. `??=` preserves the innermost original across nested
	// splices (`pressed` → `marinated$pressed` → `tofu$marinated$pressed`);
	// a bound name is what the host author wrote, so it needs no override.
	const rename = (node: { name: string; displayName?: string }) => {
		const renamed = table.get(node.name);
		if (renamed === undefined) return;
		if (table.scoped?.has(node.name)) {
			node.displayName ??= node.name;
		} else {
			delete node.displayName;
		}
		node.name = renamed;
	};
	const renameName = (name: string) => table.get(name) ?? name;

	cloned.forEach((section) => {
		if (section.intermediateDecl) rename(section.intermediateDecl);
		section.children.forEach((child) => {
			if (child.type !== ASTNodeType.Step) return;
			(child as StepAST).children.forEach((c) => {
				if (c.type === ASTNodeType.IntermediateDecl) {
					rename(c);
				} else if (c.type === ASTNodeType.Reference) {
					rename(c);
					renameRelativeTarget(c.quantity, renameName, table.scoped);
				} else if (
					c.type === ASTNodeType.Ingredient ||
					c.type === ASTNodeType.Timer
				) {
					renameRelativeTarget(c.quantity, renameName, table.scoped);
				} else if (c.type === ASTNodeType.Alternative) {
					c.options.forEach((opt) => {
						if (opt.type === ASTNodeType.Ingredient) {
							renameRelativeTarget(opt.quantity, renameName, table.scoped);
						}
					});
				}
			});
		});
	});

	return cloned;
}

/**
 * The post-rename safety net (Phase C.2): no separator survives
 * `slugify` (it collapses any run of non-alphanumerics to one hyphen), so
 * `pate$paton`, `pate·paton`, and `pate--paton` all produce the same id
 * `pate-paton` — choosing an "unlikely" separator protects nothing. This
 * checks the *slugified* result of every renamed name against a running set
 * of ids already claimed (by the host or by an earlier-spliced module) and
 * returns the names that collide, for the caller to turn into a
 * SCOPE_CONFLICT rather than silently merging two distinct intermediates.
 */
export function checkRenameCollisions(
	renamedNames: Iterable<string>,
	claimedIds: Set<string>,
): string[] {
	const collisions: string[] = [];
	for (const name of renamedNames) {
		const id = slugify(name);
		if (claimedIds.has(id)) {
			collisions.push(name);
		} else {
			claimedIds.add(id);
		}
	}
	return collisions;
}
