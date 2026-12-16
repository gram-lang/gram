// Format 2 of the composed JSON: experimental until 2.0 (format 2 RFC).
// Served as `@gram-lang/modules/format2`, apart from the stable API.
export type * from "./types";
export { moduleWarningAnchors2 } from "./anchors";
export {
	type CompiledComposedGraph2,
	compileComposedGraph2,
} from "./pipeline";
export {
	type ComposeTrace,
	toComposedAnalyzed2,
	toComposedCompiled2,
} from "./project";
