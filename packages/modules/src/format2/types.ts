/**
 * The composed JSON, format 2 (experimental until 2.0): what `@use` adds to
 * kitchen's and the analyzer's format 2, specified by the format 2 RFC (4.1,
 * 4.2). Only this stage declares `modules`: kitchen and the analyzer never
 * know about composition.
 *
 * Written apart from the internal types on purpose: nothing here derives
 * from `../types` (`ModuleInfo`, `ComposedCompilationResult`).
 */
import type { Analyzed2 } from "@gram-lang/analyzer/format2";
import type { Compiled2, Meta2 } from "@gram-lang/kitchen/format2";

/**
 * One insertion of a module into the document. Neither the binding (a
 * destructured import binds several names) nor the uri (a diamond inserts
 * the same file twice) identifies an insertion: the id does.
 */
export interface ModuleEntry2 {
	/** Opaque, unique in the document: what `sections[].module` points to. */
	id: string;
	uri: string;
	/** The local names the `@use` binds (`@use { blancs, jaunes } from …`: two). */
	bindings: string[];
	/** The id of the insertion that imports this one; omitted when the recipe itself does. */
	importedBy?: string;
	/** The module's own frontmatter, never merged into the recipe's. */
	meta: Meta2;
	/**
	 * The factor applied to the module's quantities: the product of the
	 * factors of each `@use` of the chain, root first. Omitted when 1.
	 */
	scaleFactor?: number;
	/** `stocked` (`--stock`): no section of the module is inserted. */
	mode: "inline" | "stocked";
}

export interface ComposedCompiled2 extends Compiled2 {
	/** Only when the recipe uses `@use`; in order of the import tree, parent first. */
	modules?: ModuleEntry2[];
}

export interface ComposedAnalyzed2 extends Analyzed2 {
	/** Only when the recipe uses `@use`; in order of the import tree, parent first. */
	modules?: ModuleEntry2[];
}
