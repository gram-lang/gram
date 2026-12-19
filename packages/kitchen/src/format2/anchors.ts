import { WarningCode } from "../warnings";

/**
 * What a format 2 warning can be anchored to: `ref` (with its `refKind`), a
 * place in the source (`loc`), a section (`section`).
 */
export type WarningAnchor2 = "ref" | "loc" | "section";

const REF = ["ref"] as const;
const REF_LOC = ["ref", "loc"] as const;
const LOC = ["loc"] as const;
const NONE = [] as const;

/**
 * The anchors a warning of each code always carries in format 2 (RFC 4.8),
 * checked on the whole corpus. An anchor left out may still be there: any
 * warning about an ingredient or a cookware carries `ref` and `refKind`
 * (`INVALID_UNIT` on a timer has none). `usageId` is never required: format
 * 1 does not say which mention a warning is about (open point until 2.0).
 * Experimental until 2.0, like the rest of format 2.
 */
export const warningAnchors2: Record<WarningCode, readonly WarningAnchor2[]> = {
	// About an ingredient as a whole: no place in the source.
	[WarningCode.MISSING_INGREDIENT]: REF,
	[WarningCode.MISSING_MACROS]: REF,
	[WarningCode.UNKNOWN_MASS]: REF,
	[WarningCode.INVALID_BAKERS_REFERENCE]: REF,
	[WarningCode.MULTIPLE_BAKERS_PERCENTAGE]: REF,
	// About one mention of an ingredient or a cookware.
	[WarningCode.UNDEFINED_REFERENCE]: REF_LOC,
	[WarningCode.VARIABLE_NOT_FOUND]: REF_LOC,
	[WarningCode.RELATIVE_QUANTITY_UNRESOLVED]: REF_LOC,
	[WarningCode.REFERENCE_TO_INGREDIENT]: REF_LOC,
	[WarningCode.COMPOSITE_PARENT_CONFLICT]: REF_LOC,
	[WarningCode.PASSIVE_OVERLAP_SAME_COOKWARE]: REF_LOC,
	[WarningCode.ALIAS_AFTER_BLANK]: REF_LOC,
	[WarningCode.SPACED_COMPOSITE]: REF_LOC,
	[WarningCode.OZ_AFTER_VOLUME]: REF_LOC,
	// A place in the source, about an ingredient or a cookware only
	// sometimes (a timer, a temperature, a section anchor, an intermediate
	// of an imported module, a name in both registries).
	[WarningCode.INVALID_QUANTITY]: LOC,
	[WarningCode.UNREAD_FRONTMATTER_LINE]: LOC,
	[WarningCode.INVALID_UNIT]: LOC,
	[WarningCode.INVALID_MODIFIER_COMBINATION]: LOC,
	[WarningCode.CIRCULAR_REFERENCE]: LOC,
	[WarningCode.AMBIGUOUS_NUMBER]: LOC,
	[WarningCode.MISSING_UNIT]: LOC,
	[WarningCode.INVALID_DURATION]: LOC,
	[WarningCode.DURATION_OUT_OF_RANGE]: LOC,
	[WarningCode.TIME_PARADOX]: LOC,
	[WarningCode.SCOPE_CONFLICT]: ["section", "loc"],
	// Anchors that depend on the case: a percentage the analyzer cannot
	// resolve has no `loc` (`warn-009`), a day overflow in a composed recipe
	// may have neither, a frontmatter key of the recipe itself no `loc` (the
	// AST does not keep where a key was written).
	[WarningCode.RELATIVE_QUANTITY_UNKNOWN_MASS]: NONE,
	[WarningCode.DAY_OVERFLOW]: NONE,
	[WarningCode.TRACK_CONTENTION]: NONE,
	[WarningCode.DEPRECATED_FRONTMATTER_KEY]: NONE,
	[WarningCode.INVALID_FRONTMATTER_VALUE]: NONE,
	[WarningCode.NO_BAKERS_REFERENCE]: NONE,
	// Kitchen raises it only when no module was resolved: the entry
	// document itself may be the one missing.
	[WarningCode.MODULE_NOT_FOUND]: NONE,
};
