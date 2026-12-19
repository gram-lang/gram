/*
 * The shape of each compiler message, its placeholders in braces, as the
 * warnings reference table shows it (`allDiagnosticInfo()`). Written out
 * rather than worked out from the templates at run time, so a port reads it as
 * data. `tests/lint/registry.test.ts` checks each one against its template.
 */
import { WarningCode } from "@gram-lang/kitchen";
import { ModuleWarningCode } from "../warnings";

export const compilerSummaries: Record<WarningCode, string> = {
	[WarningCode.VARIABLE_NOT_FOUND]:
		"Cannot resolve relative quantity: target intermediate '&{targetName}' is not defined.",
	[WarningCode.RELATIVE_QUANTITY_UNRESOLVED]:
		"Cannot resolve relative quantity: target ingredient '@{targetName}' was not found in the current section.",
	[WarningCode.RELATIVE_QUANTITY_UNKNOWN_MASS]:
		"Cannot compute the amount of '{item}': {reason}",
	[WarningCode.CIRCULAR_REFERENCE]:
		"Circular reference detected: '{name}' depends on itself.",
	[WarningCode.UNDEFINED_REFERENCE]:
		"Undefined reference '{prefix}{name}' — no prior step or section produces this item.",
	[WarningCode.MISSING_UNIT]:
		"{type} requires an explicit unit (e.g. min, s, °C).",
	[WarningCode.INVALID_UNIT]: 'Invalid unit "{value}" for {type}.',
	[WarningCode.SCOPE_CONFLICT]:
		"Intermediate variable '&{varName}' is redefined; variable names must be unique across the recipe.",
	[WarningCode.MISSING_INGREDIENT]:
		'Ingredient "{id}" not found in database — nutritional metrics and density conversions unavailable.',
	[WarningCode.MISSING_MACROS]:
		'Ingredient "{id}" has no macronutrient data in database — nutritional totals are partial.',
	[WarningCode.UNKNOWN_MASS]:
		'Cannot calculate mass for "{id}" — omitted from nutritional totals.',
	[WarningCode.INVALID_MODIFIER_COMBINATION]:
		'Incompatible modifiers on "{item}": {combination}.',
	[WarningCode.COMPOSITE_PARENT_CONFLICT]:
		'Composite child "{childName}" was already linked to parent "{previousParent}" — using it with a different parent "{newParent}" here means both will share the same database entry, which is very likely wrong.',
	[WarningCode.INVALID_BAKERS_REFERENCE]:
		"'{item}' cannot be the Baker's percentage reference: its quantity is computed from another ingredient, not an absolute mass.",
	[WarningCode.NO_BAKERS_REFERENCE]:
		"Baker's percentages were requested, but no ingredient of the recipe is their reference: mark one as their base (*).",
	[WarningCode.MULTIPLE_BAKERS_PERCENTAGE]:
		"'{item}' is also marked as the baker's percentage base (*), but '{reference}' already is: only one ingredient can be. '{reference}' stays the base.",
	[WarningCode.TIME_PARADOX]:
		"Timeline conflict: {cause} is pulled earlier than recipe start to satisfy {conflict}.",
	[WarningCode.TRACK_CONTENTION]:
		"Resource contention on track '{trackName}': delayed by {delay} min for '{item}'.",
	[WarningCode.DAY_OVERFLOW]:
		"Working day {day} (from section '{section}') starts {overflowMinutes} before its 24 h window opens: a long rest pushes it back. Anchor the section further back, for example ~{-{day + 1}d}, or shorten the rest.",
	[WarningCode.PASSIVE_OVERLAP_SAME_COOKWARE]:
		"Two passive timers overlap and both use #{cookware}: {item} and {other}. If one is meant to follow the other, give them the same named track, for example ~_{cookware}{…}, so they take turns.",
	[WarningCode.DURATION_OUT_OF_RANGE]:
		'Timer "{item}" is longer than 1000 years, the longest duration Gram plans with: it was capped at 1000 years.',
	[WarningCode.AMBIGUOUS_NUMBER]:
		'"{value}" on "{item}" was read as {read}: Gram reads a comma between two digits as a decimal and has no thousands separator. Write {suggestion} if that is the number you meant.',
	[WarningCode.INVALID_DURATION]:
		'Timer duration "{value}" on "{item}" is not read: {reason} Did you mean ~{{suggestion}}? It is not counted in the total time.',
	[WarningCode.INVALID_QUANTITY]:
		'Quantity "{value}" of "{item}" is not read: {reason} Did you mean {{suggestion}}? It is not counted in the shopping list or the nutrition.',
	[WarningCode.OZ_AFTER_VOLUME]:
		'"{value}" of "{item}" is a weight: oz weighs, {suggestion} measures a volume. Write {suggestion} if a volume is meant.',
	[WarningCode.SPACED_COMPOSITE]:
		'"{item}" and "{parent}" are read as two separate ingredients: a composite takes "<" with no space around it. Write {suggestion} right after "{item}" if "{item}" comes from "{parent}"; as written, both are counted in the shopping list.',
	[WarningCode.DEPRECATED_FRONTMATTER_KEY]:
		'Frontmatter key "{key}" of module "{specifier}" is deprecated and will be removed in 2.0.0: write "{suggestion}" in that module instead.',
	[WarningCode.INVALID_FRONTMATTER_VALUE]:
		'Frontmatter key "{key}" of module "{specifier}" is not read: "{value}" is not {expected}.',
	[WarningCode.UNREAD_FRONTMATTER_LINE]:
		'A part of the frontmatter of module "{specifier}" is not read: the frontmatter only holds flat "key: value" lines.',
	[WarningCode.REFERENCE_TO_INGREDIENT]:
		'"&{name}" refers to an intermediate, but "{name}" is a raw ingredient: write {suggestion} to mention it again.',
	[WarningCode.ALIAS_AFTER_BLANK]:
		'"{written}" is read as "{item}" then text: an alias is glued to the colon. Write {suggestion} if "{alias}" is the name to show; as written, {quantity} is not read.',
	[WarningCode.MODULE_NOT_FOUND]:
		'Module "{specifier}" could not be found or resolved.',
};

export const moduleSummaries: Record<ModuleWarningCode, string> = {
	[ModuleWarningCode.MODULE_PARSE_ERROR]:
		'Syntax error in imported module "{specifier}": {parseMessage}',
	[ModuleWarningCode.MODULE_CYCLE]: "Circular module import detected: {chain}.",
	[ModuleWarningCode.MODULE_DEPTH_EXCEEDED]:
		'Import depth limit exceeded ({depth}) while importing "{specifier}".',
	[ModuleWarningCode.MODULE_EXPORT_NOT_FOUND]:
		"Module \"{specifier}\" does not export '&{exported}' — it exists in the module but isn't re-exported. Add '-> &{exported}' to the section that produces it.",
	[ModuleWarningCode.UNUSED_IMPORT]:
		"Unused import '&{local}' from \"{specifier}\".",
	[ModuleWarningCode.UNRESOLVED_MODULE_YIELD]:
		"Cannot compute yield for '&{binding}' from \"{specifier}\": missing physical mass data for one or more ingredients.",
	[ModuleWarningCode.ESTIMATED_MODULE_YIELD]:
		"Yield of '&{binding}' from \"{specifier}\" is estimated using standard ingredient densities or unit weights. Scale factor is approximate.",
	[ModuleWarningCode.MODULE_UNIT_MISMATCH]:
		"Unit mismatch for '&{binding}' from \"{specifier}\": requested in '{requestedUnit}' but yields in '{yieldUnit}' without a conversion density.",
	[ModuleWarningCode.MODULE_BATCH_INTERPRETATION]:
		"'&{binding}' from \"{specifier}\" requested without unit — scaled as {batches} batch(es) of the module.",
	[ModuleWarningCode.IMPORTED_BAKERS_REFERENCE_DROPPED]:
		'Baker\'s percentage base (*) from "{specifier}" is scoped to its own module and was not imported.',
	[ModuleWarningCode.DENSITY_OVERRIDE_SHADOWED]:
		'Density for "{ingredient}" in host recipe ({hostValue}) overrides module "{specifier}" ({moduleValue}).',
	[ModuleWarningCode.MODULE_SURPLUS]:
		"Scaling \"{specifier}\" for '&{binding}' yields a surplus: {surplus}.",
	[ModuleWarningCode.MODULE_SPECIFIER_INVALID]:
		'Invalid module path "{specifier}": {reason}',
	[ModuleWarningCode.MODULE_SCHEME_UNSUPPORTED]:
		'Unsupported URL scheme in module specifier: "{specifier}".',
	[ModuleWarningCode.STOCKED_RETRO_PLANNING_IGNORED]:
		'Stocked module "{specifier}" has a retro-planning offset "~{...}", which is ignored because stocked items require no prep time.',
	[ModuleWarningCode.RETRO_PLANNING_OVERRIDE_SHADOWED]:
		'Host retro-planning offset on "@use {specifier}" overrides the module\'s internal offset.',
	[ModuleWarningCode.MODULE_BINDING_SHADOWS_INGREDIENT]:
		"Imported binding '&{binding}' from \"{specifier}\" shares name with a database ingredient.",
	[ModuleWarningCode.STOCKED_DESTRUCTURED_NUTRITION_BLENDED]:
		'Stocked module "{specifier}" uses destructured imports — nutrition profile is averaged across the entire module.',
};
