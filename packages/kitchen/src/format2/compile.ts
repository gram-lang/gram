import type { RecipeAST } from "@gram-lang/parser";
import { compile, type CompilerOptions } from "../core";
import { toCompiled2 } from "./project";
import type { Compiled2 } from "./types";

/**
 * `compile()` then `toCompiled2()`, in one call: the recipe in format 2.
 * Experimental until 2.0. The analyzer still reads format 1: to analyze,
 * call `compile()`, `analyze()`, then `toAnalyzed2()`. A recipe with `@use`
 * goes through `compileComposedGraph2()` (`@gram-lang/modules/format2`),
 * which keeps its module insertions.
 *
 * @experimental
 */
export function compile2(ast: RecipeAST, options?: CompilerOptions): Compiled2 {
	return toCompiled2(compile(ast, options));
}
