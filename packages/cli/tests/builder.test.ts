import { describe, it, expect, afterEach } from "bun:test";
import { buildFiles } from "../src/services/builder";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
	ComposedAnalyzed2,
	ComposedCompiled2,
} from "@gram-lang/modules/format2";
import { writeTmpFile, cleanupTmpFile, makeDb } from "./helpers";

describe("buildFiles", () => {
	const paths: string[] = [];

	afterEach(async () => {
		while (paths.length > 0) await cleanupTmpFile(paths.pop()!);
	});

	async function tmp(content: string): Promise<string> {
		const path = await writeTmpFile(content);
		paths.push(path);
		return path;
	}

	it("compiles each file and derives its slug from the basename", async () => {
		const a = await tmp("## Prep\n[Mix] Add @flour{200g}.\n");
		const results = await buildFiles([a]);
		expect(results).toHaveLength(1);
		expect(results[0]?.file).toBe(a);
		expect(results[0]?.slug).toBe(a.split("/").pop()?.replace(".gram", ""));
		expect((results[0]!.data as any).shopping_list[0].id).toBe("flour");
	});

	it("builds multiple files concurrently, preserving order", async () => {
		const a = await tmp("## Prep\n[Mix] Add @flour{100g}.\n");
		const b = await tmp("## Prep\n[Mix] Add @sugar{50g}.\n");
		const results = await buildFiles([a, b]);
		expect(results.map((r) => r.file)).toEqual([a, b]);
	});

	it("applies a scaleFactor when provided", async () => {
		const a = await tmp("## Prep\n[Mix] Add @flour{200g}.\n");
		const results = await buildFiles([a], { scaleFactor: 2 });
		expect((results[0]!.data as any).shopping_list[0].qty).toBe(400);
	});

	it("writes format 1 by default", async () => {
		const a = await tmp("## Prep\n\nAdd @flour{200g}.\n");
		const data = (await buildFiles([a]))[0]!.data;
		expect(data).not.toHaveProperty("format");
		expect(data).toHaveProperty("shopping_list");
	});

	it("writes format 2 when asked, compiled without a database", async () => {
		const a = await tmp("## Prep\n\nAdd @flour{200g}.\n");
		const data = (await buildFiles([a], { format: "2", scaleFactor: 2 }))[0]!
			.data as ComposedCompiled2;
		expect(data.format).toBe(2);
		expect(data.stage).toBe("compiled");
		expect(data.scaleFactor).toBe(2);
	});

	it("writes format 2 analyzed with a database", async () => {
		const a = await tmp("## Prep\n\nAdd @flour{200g}.\n");
		const db = makeDb({ flour: { density: 0.6 } });
		const data = (await buildFiles([a], { format: "2", db }))[0]!
			.data as ComposedAnalyzed2;
		expect(data.stage).toBe("analyzed");
		expect(data).toHaveProperty("analysis");
	});

	it("keeps the module insertions in format 2", async () => {
		const a = await tmp(
			'@use "./base.gram" as &base\n\n## Bake\n\nAdd &base{}.\n',
		);
		const base = join(dirname(a), "base.gram");
		paths.push(base);
		await writeFile(base, "## Base ->&base\n\nMix @flour{100 g}.\n");
		const data = (await buildFiles([a], { format: "2" }))[0]!
			.data as ComposedCompiled2;
		expect(data.modules?.map((m) => m.id)).toEqual(["m0"]);
		expect(data.sections[0].module).toBe("m0");
	});
});
