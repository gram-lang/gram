import { describe, expect, it } from "bun:test";
import ts from "typescript";
import { checkParse } from "../src/checks/parse";
import { classifyCallExpectation } from "../src/classify";
import type { Snippet } from "../src/types";

/** Classifies the first `getAST(...)` call of a test snippet. */
function classify(code: string) {
	const file = ts.createSourceFile("t.ts", code, ts.ScriptTarget.Latest, true);
	let found: ts.CallExpression | undefined;
	const visit = (node: ts.Node) => {
		if (
			!found &&
			ts.isCallExpression(node) &&
			ts.isIdentifier(node.expression) &&
			node.expression.text === "getAST"
		) {
			found = node;
		}
		ts.forEachChild(node, visit);
	};
	visit(file);
	if (!found) throw new Error("no getAST call");
	return classifyCallExpectation(found);
}

const snippet = (content: string, label: string): Snippet => ({
	id: "t.ts:1",
	sourceKind: "inline-test-literal",
	file: "t.ts",
	line: 1,
	content,
	label,
	expectation: "must-parse",
});

describe("classifyCallExpectation", () => {
	it("expects a throw when getAST is what the toThrow wraps", () => {
		expect(classify(`expect(() => getAST("x")).toThrow();`)).toBe("must-throw");
	});

	it("expects a parse when the toThrow asserts an outer call's error", () => {
		expect(
			classify(`expect(() => resolveScaleFactor(compile(getAST(src)), t)).toThrow(E);`),
		).toBe("must-parse");
	});

	it("expects a parse under .not.toThrow()", () => {
		expect(classify(`expect(() => getAST("x")).not.toThrow();`)).toBe("must-parse");
	});
});

describe("checkParse on formatGram inputs", () => {
	it("accepts an input the formatter repairs into valid Gram", () => {
		const outcome = checkParse(snippet("Separate @yolks{3}^ < @eggs{3}.\n", "formatGram"));
		expect(outcome.findings).toEqual([]);
		expect(outcome.ast).not.toBeNull();
	});

	it("only notes an input that stays unparsable after formatting", () => {
		const outcome = checkParse(snippet("Add @flour{ 200 g}.\n", "formatGram"));
		expect(outcome.findings.map((f) => f.severity)).toEqual(["info"]);
	});

	it("still flags the same input fed to getAST", () => {
		const outcome = checkParse(snippet("Add @flour{ 200 g}.\n", "getAST"));
		expect(outcome.findings.map((f) => f.severity)).toEqual(["flag"]);
	});
});
