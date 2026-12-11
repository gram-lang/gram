import type { ArgDef, CommandDef, CommandMeta, Resolvable } from "citty";
import { commands, VERBOSE_FLAGS } from "../commands/registry";

/** An option or a positional argument of a `gram` command. */
export interface OptionSpec {
	/** As declared, such as `meal-times`. The command line also accepts `--mealTimes`. */
	name: string;
	/** `boolean` options also accept `--no-<name>`. */
	type: "boolean" | "string" | "enum" | "positional";
	/** Short forms, without the dash: `["o"]` for `-o`. */
	aliases: string[];
	/** The values an `enum` option accepts. */
	values?: string[];
	required: boolean;
	description?: string;
}

/** A `gram` command, its options and its subcommands. */
export interface CommandSpec {
	name: string;
	aliases: string[];
	description?: string;
	/** On the root command: the options every command accepts. */
	options: OptionSpec[];
	subCommands: CommandSpec[];
}

async function resolve<T>(
	value: Resolvable<T> | undefined,
): Promise<T | undefined> {
	return typeof value === "function"
		? (value as () => T | Promise<T>)()
		: value;
}

function toList(value: string | string[] | undefined): string[] {
	return value === undefined ? [] : [value].flat();
}

function describeOption(name: string, arg: ArgDef): OptionSpec {
	return {
		name,
		type: arg.type ?? "string",
		aliases: toList("alias" in arg ? arg.alias : undefined),
		...(arg.type === "enum" && arg.options ? { values: [...arg.options] } : {}),
		required: arg.required === true,
		...(arg.description ? { description: arg.description } : {}),
	};
}

async function describeCommand(
	name: string,
	def: CommandDef,
): Promise<CommandSpec> {
	const meta: CommandMeta = (await resolve(def.meta)) ?? {};
	const args = (await resolve(def.args)) ?? {};
	const subCommands: CommandSpec[] = [];
	for (const [subName, sub] of Object.entries(
		(await resolve(def.subCommands)) ?? {},
	)) {
		const subDef = await resolve(sub);
		if (subDef) subCommands.push(await describeCommand(subName, subDef));
	}
	return {
		name,
		aliases: toList(meta.alias),
		...(meta.description ? { description: meta.description } : {}),
		options: Object.entries(args).map(([n, a]) => describeOption(n, a)),
		subCommands,
	};
}

const GLOBAL_OPTIONS: OptionSpec[] = [
	...VERBOSE_FLAGS.map(
		(name): OptionSpec => ({
			name,
			type: "boolean",
			aliases: [],
			required: false,
			description: "Print full stack traces on error",
		}),
	),
	{
		name: "help",
		type: "boolean",
		aliases: ["h"],
		required: false,
		description: "Show the usage of the command",
	},
	{
		name: "version",
		type: "boolean",
		aliases: ["v"],
		required: false,
		description: "Show the version of gram",
	},
];

/**
 * The commands of `gram` as data: each command with its options and its
 * subcommands, for tools such as doc checkers or shell completion. Loads every
 * command module, so call it once and keep the result.
 */
export async function describeCommands(): Promise<CommandSpec> {
	const root = await describeCommand("gram", { subCommands: commands });
	return { ...root, options: GLOBAL_OPTIONS };
}
