import { describe, it, expect } from "bun:test";
import { describeCommands, type CommandSpec } from "../src/lib";
import { commands } from "../src/commands/registry";

const root = await describeCommands();

function command(...path: string[]): CommandSpec {
	let cmd = root;
	for (const name of path) {
		const sub = cmd.subCommands.find((c) => c.name === name);
		if (!sub) throw new Error(`No command gram ${path.join(" ")}`);
		cmd = sub;
	}
	return cmd;
}

describe("describeCommands", () => {
	it("describes every command of the registry, in order", () => {
		expect(root.name).toBe("gram");
		expect(root.subCommands.map((c) => c.name)).toEqual(Object.keys(commands));
	});

	it("gives the global options on the root command", () => {
		const names = root.options.map((o) => o.name);
		expect(names).toEqual(["verbose", "debug", "help", "version"]);
		expect(root.options.find((o) => o.name === "help")?.aliases).toEqual(["h"]);
	});

	it("resolves the lazy subcommands", () => {
		expect(command("db", "search").name).toBe("search");
		expect(command("config").subCommands.length).toBeGreaterThan(0);
	});

	it("gives the options with their type, aliases and positionals", () => {
		const build = command("build").options;
		expect(build.find((o) => o.name === "output")).toMatchObject({
			type: "string",
			aliases: ["o"],
		});
		expect(build.find((o) => o.name === "pretty")?.type).toBe("boolean");
		expect(build.find((o) => o.name === "pattern")?.type).toBe("positional");
	});

	it("keeps the option names as declared", () => {
		const plan = command("plan").options.map((o) => o.name);
		expect(plan).toContain("serve");
		expect(plan).toContain("meal-times");
	});
});
