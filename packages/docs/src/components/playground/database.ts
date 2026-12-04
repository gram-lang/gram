import type { IngredientData } from "@gram-lang/analyzer";

export type DatabaseParseResult =
	| { ok: true; database: Record<string, IngredientData> }
	| { ok: false; error: string; offset?: number };

/**
 * Parses an edited `ingredients.yaml` string into a database object using the
 * lazy-loaded `yaml` parser. Returns a structured error (with optional offset)
 * so the caller can keep the last valid database while the user is typing.
 */
export async function parseDatabaseYaml(
	raw: string,
	expectedObjectMessage: string,
): Promise<DatabaseParseResult> {
	try {
		const { parse } = await import("yaml");
		const parsed = parse(raw);
		if (parsed === null || parsed === undefined) {
			return { ok: true, database: {} };
		}
		if (typeof parsed !== "object" || Array.isArray(parsed)) {
			return { ok: false, error: expectedObjectMessage };
		}
		// While typing a new key (e.g. `mehl:` before its indented fields), YAML
		// parses the entry value as `null`. Skip non-object entries so the
		// analyzer never crashes mid-keystroke.
		const sanitized: Record<string, IngredientData> = {};
		for (const [key, value] of Object.entries(
			parsed as Record<string, unknown>,
		)) {
			if (value && typeof value === "object" && !Array.isArray(value)) {
				sanitized[key] = value as IngredientData;
			}
		}
		return { ok: true, database: sanitized };
	} catch (err) {
		const offset =
			err &&
			typeof err === "object" &&
			"pos" in err &&
			Array.isArray((err as { pos?: unknown }).pos) &&
			typeof (err as { pos: unknown[] }).pos[0] === "number"
				? ((err as { pos: number[] }).pos[0] as number)
				: undefined;
		return {
			ok: false,
			error: err instanceof Error ? err.message : String(err),
			offset,
		};
	}
}
