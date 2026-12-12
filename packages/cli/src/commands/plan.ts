import { defineCommand } from "citty";
import { version } from "../../package.json";
import { loadConfig } from "../core/config";
import { ExitCode, exitOnError } from "../errors";
import { PLAN_ARGS, runPlan } from "../services/plan-run";

export default defineCommand({
	meta: {
		name: "plan",
		version,
		description:
			"Plan a recipe: the days, the visits to the kitchen and what to take out. With --serve, backward from the time it is served; without, the earliest it could be ready",
	},
	args: PLAN_ARGS,
	async run({ args, rawArgs }) {
		const config = await loadConfig();
		try {
			await runPlan(args, rawArgs, { config });
			process.exit(ExitCode.Ok);
		} catch (err) {
			exitOnError(err);
		}
	},
});
