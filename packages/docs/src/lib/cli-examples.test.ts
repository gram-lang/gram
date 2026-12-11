import { describe, expect, it } from "bun:test";
import type { CommandSpec, OptionSpec } from "@gram-lang/cli";
import {
	blockCommands,
	checkCommand,
	cliSpec,
	extractCommands,
	tokenize,
} from "./cli-examples";

const option = (
	name: string,
	type: OptionSpec["type"],
	aliases: string[] = [],
): OptionSpec => ({ name, type, aliases, required: false });

const command = (
	name: string,
	options: OptionSpec[] = [],
	subCommands: CommandSpec[] = [],
): CommandSpec => ({ name, aliases: [], options, subCommands });

const SPEC = command(
	"gram",
	[
		option("verbose", "boolean"),
		option("help", "boolean", ["h"]),
		option("version", "boolean", ["v"]),
	],
	[
		command("build", [
			option("file", "positional"),
			option("out", "string", ["o"]),
			option("watch", "boolean"),
		]),
		command("plan", [
			option("file", "positional"),
			option("meal-times", "string"),
			option("serve", "string"),
		]),
		command("db", [], [command("search", [option("query", "positional")])]),
	],
);

const check = (line: string) => checkCommand(SPEC, tokenize(line));

describe("tokenize", () => {
	it("removes the quotes and stops at a comment", () => {
		expect(
			tokenize(`gram plan "my recipe.gram" --serve '19:30' # dinner`),
		).toEqual(["gram", "plan", "my recipe.gram", "--serve", "19:30"]);
		expect(tokenize("gram build a#b")).toEqual(["gram", "build", "a#b"]);
		expect(tokenize(`gram build ""`)).toEqual(["gram", "build", ""]);
	});
});

describe("checkCommand", () => {
	it("accepts the commands and options that exist", () => {
		expect(check("gram build recipe.gram -o dist --watch")).toEqual([]);
		expect(check("gram build <file> --out=<dir>")).toEqual([]);
		expect(check("gram build recipe.gram --no-watch")).toEqual([]);
		expect(
			check("gram plan x.gram --meal-times 12:30 --mealTimes 20:00"),
		).toEqual([]);
		expect(check("gram db search flour")).toEqual([]);
		expect(check("gram db")).toEqual([]);
	});

	it("accepts the global options on any command", () => {
		expect(check("gram --version")).toEqual([]);
		expect(check("gram -h")).toEqual([]);
		expect(check("gram db search --help --verbose")).toEqual([]);
	});

	it("does not read the value of an option as an option", () => {
		expect(check("gram plan x.gram --serve -1")).toEqual([]);
		expect(check("gram build x.gram --out --bogus")).toEqual([]);
	});

	it("reports an unknown command or subcommand", () => {
		expect(check("gram frobnicate")).toEqual([
			'unknown command "gram frobnicate"',
		]);
		expect(check("gram db serch flour")).toEqual([
			'unknown command "gram db serch"',
		]);
	});

	it("reports an unknown option", () => {
		expect(check("gram build x.gram --bogus -q")).toEqual([
			'"gram build" has no option --bogus',
			'"gram build" has no option -q',
		]);
		expect(check("gram plan x.gram --no-serve")).toEqual([
			'"gram plan" has no option --no-serve',
		]);
		expect(check("gram build --watch=true --wach")).toEqual([
			'"gram build" has no option --wach',
		]);
	});
});

describe("extractCommands", () => {
	it("joins the continuations and splits the chains", () => {
		const commands = blockCommands(
			[
				"# build, then plan",
				"$ npx gram build x.gram \\",
				"    --out dist && gram plan x.gram | less",
				"npm install -g @gram-lang/cli; sudo gram db",
			].join("\n"),
			10,
		);
		expect(commands.map((c) => [c.line, c.text])).toEqual([
			[11, "gram build x.gram --out dist"],
			[11, "gram plan x.gram"],
			[13, "gram db"],
		]);
	});

	it("reads the shell blocks and the inline spans, not the other blocks", () => {
		const page = [
			"Run `gram build x.gram` or ``gram`` alone.", // 1
			"", // 2
			"```bash", // 3
			"gram plan x.gram", // 4
			"```", // 5
			"", // 6
			'```bash check="off" reason="an old form"', // 7
			"gram old", // 8
			"```", // 9
			"", // 10
			"```md", // 11
			"`gram inside a block`", // 12
			"```", // 13
			"", // 14
			"   ```sh", // 15
			"   gram db search", // 16
			"   ```", // 17
		].join("\n");
		expect(
			extractCommands(page).map((c) => [c.line, c.origin, c.text]),
		).toEqual([
			[1, "inline", "gram build x.gram"],
			[4, "block", "gram plan x.gram"],
			[16, "block", "gram db search"],
		]);
	});
});

describe("the commands of the CLI", () => {
	it("are those of the registry, with their options", async () => {
		const spec = await cliSpec();
		const ok = (line: string) =>
			expect(checkCommand(spec, tokenize(line))).toEqual([]);
		ok("gram build recipe.gram -o out.json");
		ok("gram plan recipe.gram --serve 19:30 --meal-times 12:30");
		ok("gram db search flour");
		expect(checkCommand(spec, tokenize("gram frobnicate"))).toHaveLength(1);
	});
});
