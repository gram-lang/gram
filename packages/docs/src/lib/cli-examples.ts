/**
 * The `gram` commands of a page, checked against the commands of the CLI
 * (`describeCommands()` of `@gram-lang/cli`): every command, subcommand and
 * option they name must exist. The values of the options are not checked.
 *
 * Where the commands are found:
 *
 * - the ```bash, ```sh, ```shell, ```console and ```zsh blocks, unless marked
 *   `check="off" reason="..."`: each line (with its `\` continuations), split
 *   on `&&`, `||`, `;` and `|`, without a leading `$ `, `npx`, `bunx` or
 *   `sudo`; `#` comments are skipped, and so are the commands that do not
 *   start with `gram`;
 * - the inline spans of the text, such as `` `gram plan --serve 19:30` ``.
 *
 * A placeholder (`<file>`) counts as a positional argument.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CommandSpec, OptionSpec } from "@gram-lang/cli";
import {
	CONTENT_DIR,
	docPages,
	type Lang,
	READMES,
	readReadme,
} from "./doc-examples";
import { extractFences } from "./json-excerpt";

export type CommandOrigin = "block" | "inline";

export interface DocCommand {
	/** Line of the command in the page, from 1. */
	line: number;
	origin: CommandOrigin;
	/** For a command of a block: the line of the block's opening fence. */
	fence?: number;
	/** The command as written, without its prompt or `npx`. */
	text: string;
	tokens: string[];
}

/** The languages of a shell block. */
export const SHELL_LANGS: ReadonlySet<string> = new Set([
	"bash",
	"sh",
	"shell",
	"console",
	"zsh",
]);

const LAUNCHERS = new Set(["npx", "bunx", "sudo"]);

/**
 * The words of a command line, quotes removed. A `#` at the start of a word
 * ends the line (a comment).
 */
export function tokenize(line: string): string[] {
	const tokens: string[] = [];
	let word = "";
	let quote = "";
	let inWord = false;
	for (const c of line) {
		if (quote) {
			if (c === quote) quote = "";
			else word += c;
		} else if (c === '"' || c === "'") {
			quote = c;
			inWord = true;
		} else if (c === "#" && !inWord) {
			break;
		} else if (/\s/.test(c)) {
			if (inWord) tokens.push(word);
			word = "";
			inWord = false;
		} else {
			word += c;
			inWord = true;
		}
	}
	if (inWord) tokens.push(word);
	return tokens;
}

/** The `gram` commands of a line, launchers removed; `[]` for any other line. */
function gramCommands(line: string): { text: string; tokens: string[] }[] {
	const found = [];
	for (const part of line.replace(/^\s*\$\s+/, "").split(/&&|\|\||;|\|/)) {
		let tokens = tokenize(part.trim());
		let skipped = 0;
		while (LAUNCHERS.has(tokens[0] ?? "")) {
			tokens = tokens.slice(1);
			skipped++;
		}
		if (tokens[0] !== "gram") continue;
		const text = part
			.trim()
			.split(/\s+/)
			.slice(skipped)
			.join(" ")
			.replace(/\s+#.*$/, "");
		found.push({ text, tokens });
	}
	return found;
}

/** The `gram` commands of a shell block's body; `line` is that of its first line. */
export function blockCommands(
	body: string,
	line: number,
	fence?: number,
): DocCommand[] {
	const commands: DocCommand[] = [];
	const lines = body.split("\n");
	for (let i = 0; i < lines.length; i++) {
		const start = i;
		let joined = lines[i]!;
		while (/\\\s*$/.test(joined) && i + 1 < lines.length) {
			joined = `${joined.replace(/\\\s*$/, "")} ${lines[++i]!.trim()}`;
		}
		for (const command of gramCommands(joined)) {
			commands.push({
				line: line + start,
				origin: "block",
				...(fence === undefined ? {} : { fence }),
				...command,
			});
		}
	}
	return commands;
}

const INLINE_RE = /(?<!`)`(gram [^`]+)`(?!`)/g;

/**
 * Every `gram` command of a page: those of its shell blocks (not marked
 * `check="off"`) and its inline spans outside any block.
 */
export function extractCommands(text: string): DocCommand[] {
	const commands: DocCommand[] = [];
	const lines = text.split("\n");
	const inFence = new Set<number>();
	for (const fence of extractFences(text)) {
		for (let i = fence.start - 1; i <= fence.end; i++) inFence.add(i);
		if (!SHELL_LANGS.has(fence.lang) || fence.attrs.check === "off") continue;
		commands.push(...blockCommands(fence.body, fence.line + 1, fence.line));
	}
	lines.forEach((line, i) => {
		if (inFence.has(i)) return;
		for (const match of line.matchAll(INLINE_RE)) {
			const command = match[1]!.trim();
			commands.push({
				line: i + 1,
				origin: "inline",
				text: command,
				tokens: tokenize(command),
			});
		}
	});
	return commands.sort((a, b) => a.line - b.line);
}

const kebab = (name: string) =>
	name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const camel = (name: string) =>
	name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** The flags an option answers to: `--meal-times`, `--mealTimes`, `--no-x`, `-o`. */
function flagsOf(option: OptionSpec): string[] {
	const flags: string[] = [];
	for (const name of new Set([
		option.name,
		kebab(option.name),
		camel(option.name),
	])) {
		flags.push(`--${name}`);
		if (option.type === "boolean") flags.push(`--no-${name}`);
	}
	for (const alias of option.aliases) {
		flags.push(alias.length === 1 ? `-${alias}` : `--${alias}`);
	}
	return flags;
}

function subCommand(command: CommandSpec, word: string) {
	return command.subCommands.find(
		(sub) => sub.name === word || sub.aliases.includes(word),
	);
}

/**
 * What is wrong with a `gram` command (its words, `gram` first): an unknown
 * command or subcommand, an unknown option. `[]` when it exists.
 */
export function checkCommand(root: CommandSpec, tokens: string[]): string[] {
	let command = root;
	const path = ["gram"];
	let i = 1;
	for (; i < tokens.length && command.subCommands.length > 0; i++) {
		const word = tokens[i]!;
		if (word.startsWith("-")) break;
		const sub = subCommand(command, word);
		if (!sub) {
			if (command.options.some((o) => o.type === "positional")) break;
			return [`unknown command "${[...path, word].join(" ")}"`];
		}
		command = sub;
		path.push(sub.name);
	}
	const flags = new Map<string, OptionSpec>();
	for (const option of [...root.options, ...command.options]) {
		if (option.type === "positional") continue;
		for (const flag of flagsOf(option)) flags.set(flag, option);
	}
	const problems: string[] = [];
	for (; i < tokens.length; i++) {
		const word = tokens[i]!;
		if (!word.startsWith("-") || word === "-" || word === "--") continue;
		if (/^-\d/.test(word)) continue; // a negative number
		const [flag = word, value] = word.split(/=(.*)/s);
		const option = flags.get(flag);
		if (!option) {
			problems.push(`"${path.join(" ")}" has no option ${flag}`);
			continue;
		}
		if (option.type !== "boolean" && value === undefined) i++; // its value
	}
	return problems;
}

let spec: Promise<CommandSpec> | undefined;

/** The commands of the CLI, loaded once. */
export function cliSpec(): Promise<CommandSpec> {
	spec ??= import("@gram-lang/cli").then((cli) => cli.describeCommands());
	return spec;
}

export interface PageCommands {
	/** The page, relative to `src/content/docs`. */
	page: string;
	lang: Lang;
	commands: DocCommand[];
}

/** The `gram` commands of every page of the docs. */
export function collectCommands(): PageCommands[] {
	return docPages().map(({ page, lang }) => ({
		page,
		lang,
		commands: extractCommands(readFileSync(join(CONTENT_DIR, page), "utf-8")),
	}));
}

/** The `gram` commands of every README of `READMES`. */
export function collectReadmeCommands(): Omit<PageCommands, "lang">[] {
	return READMES.map((page) => ({
		page,
		commands: extractCommands(readReadme(page)),
	}));
}

/** `page:line command => problem`, one line per problem. */
export function commandProblems(
	spec: CommandSpec,
	page: string,
	commands: DocCommand[],
): string[] {
	return commands.flatMap((command) =>
		checkCommand(spec, command.tokens).map(
			(problem) => `${page}:${command.line} ${command.text} => ${problem}`,
		),
	);
}
