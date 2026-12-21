import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import type { DocumentState } from "../src/document-state";
import { sessionChoicesOf } from "../src/views";

// The session panel counts portions from the recipe as written: read strictly,
// a range giving its low bound, the portions a target guarantees (RFC format
// 2, 4.2.1). `parseFloat` read `6-7` as 6 and `4 parts` as 4.
function choices(portions: string) {
	const compilation = compile(
		getAST(`---\nportions: ${portions}\n---\n\nMix @flour{200%g}.\n`),
	);
	return sessionChoicesOf({ compilation } as unknown as DocumentState, {
		bakersMath: false,
	});
}

describe("session choices: portions", () => {
	it("gives a single count as it is", () => {
		const c = choices("4");
		expect(c?.portions).toBe(4);
		expect(c?.portionsRange).toBeUndefined();
	});

	it("gives the low bound of a range, flagged as such", () => {
		const c = choices("6-7");
		expect(c?.portions).toBe(6);
		expect(c?.portionsRange).toBe(true);
	});

	it("gives no portions for a value Gram cannot read as a count", () => {
		expect(choices("4 parts")?.portions).toBeUndefined();
	});
});
