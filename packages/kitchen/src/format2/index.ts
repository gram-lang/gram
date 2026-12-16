// Format 2 of the compiled JSON: experimental until 2.0 (format 2 RFC).
// Served as `@gram-lang/kitchen/format2`, apart from the stable API, so the
// analyzer and modules can build their own stage on top of it.
export type { ShoppingTrace } from "../shopping";
export type * from "./types";
export { compile2 } from "./compile";
export { type WarningAnchor2, warningAnchors2 } from "./anchors";
export {
	inMentionOrder,
	keepMentionFractions,
	metaOf,
	shoppingEntriesOf,
	shoppingWithTrace,
	toCompiled2,
} from "./project";
