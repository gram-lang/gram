import type { WarningAnchor2 } from "@gram-lang/kitchen/format2";
import { ModuleWarningCode } from "../warnings";

const LOC = ["loc"] as const;

/**
 * The anchors a warning of each module code always carries in format 2 (RFC
 * 4.8), next to kitchen's `warningAnchors2`: every one points at its `@use`
 * line, or at the syntax error of the module that does not parse.
 * Experimental until 2.0, like the rest of format 2.
 */
export const moduleWarningAnchors2: Record<
	ModuleWarningCode,
	readonly WarningAnchor2[]
> = {
	[ModuleWarningCode.MODULE_PARSE_ERROR]: LOC,
	[ModuleWarningCode.MODULE_CYCLE]: LOC,
	[ModuleWarningCode.MODULE_DEPTH_EXCEEDED]: LOC,
	[ModuleWarningCode.MODULE_EXPORT_NOT_FOUND]: LOC,
	[ModuleWarningCode.UNUSED_IMPORT]: LOC,
	[ModuleWarningCode.UNRESOLVED_MODULE_YIELD]: LOC,
	[ModuleWarningCode.ESTIMATED_MODULE_YIELD]: LOC,
	[ModuleWarningCode.MODULE_UNIT_MISMATCH]: LOC,
	[ModuleWarningCode.MODULE_BATCH_INTERPRETATION]: LOC,
	[ModuleWarningCode.IMPORTED_BAKERS_REFERENCE_DROPPED]: LOC,
	// Intentional: no `ref` on the ingredient until 2.0. The code predates
	// 1.3.0 (no format 1 field added), and the projection would have to replay
	// the recursive merge of `densities:` to name it.
	[ModuleWarningCode.DENSITY_OVERRIDE_SHADOWED]: LOC,
	[ModuleWarningCode.MODULE_SURPLUS]: LOC,
	[ModuleWarningCode.MODULE_SPECIFIER_INVALID]: LOC,
	[ModuleWarningCode.MODULE_SCHEME_UNSUPPORTED]: LOC,
	[ModuleWarningCode.STOCKED_RETRO_PLANNING_IGNORED]: LOC,
	[ModuleWarningCode.RETRO_PLANNING_OVERRIDE_SHADOWED]: LOC,
	[ModuleWarningCode.MODULE_BINDING_SHADOWS_INGREDIENT]: LOC,
	[ModuleWarningCode.STOCKED_DESTRUCTURED_NUTRITION_BLENDED]: LOC,
};
