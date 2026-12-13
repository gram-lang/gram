/**
 * Mechanical rules of the prose of the docs and the blog (see
 * "Documentation & prose" in .agents/AGENTS.md), checked by
 * `prose-lint.test.ts` on every page of `src/content/`:
 *
 * - no em dash (`—`) in the prose, EN or FR: a comma, a colon, a period,
 *   parentheses or a hyphen instead;
 * - no `---` rule right before or after a heading (the docs only: the
 *   release posts of the blog written before the rule keep theirs);
 * - no `<Term />` tag (none is left, none may come back).
 *
 * What is not prose is left out: the frontmatter, code blocks (fenced, at
 * any indentation), inline code, HTML comments, and text in quotes ("…",
 * “…”, « … »), where a real output of Gram may show one (`"Run sheet —
 * Entremets"` in a table cell).
 */

export interface ProseProblem {
	/** 1-based line in the page. */
	line: number;
	rule: "em-dash" | "rule-around-heading" | "term-tag";
	message: string;
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^#{1,6}\s/;
const RULE = /^\s*---\s*$/;

/** A line of prose with what is not prose blanked out. */
export function proseOf(line: string): string {
	return line
		.replace(/(`+)[^`]*?\1/g, " ")
		.replace(/"[^"]*"/g, " ")
		.replace(/“[^”]*”/g, " ")
		.replace(/«[^»]*»/g, " ");
}

/** How many backticks of the line stand alone (not in a ``` run). */
function loneBackticks(line: string): number {
	return (line.match(/(?<!`)`(?!`)/g) ?? []).length;
}

export interface LintOptions {
	/** Whether a `---` rule next to a heading counts (the docs: yes; the old release posts of the blog have some). */
	rulesAroundHeadings?: boolean;
}

export function lintProse(
	text: string,
	{ rulesAroundHeadings = true }: LintOptions = {},
): ProseProblem[] {
	const lines = text.split(/\r?\n/);
	const problems: ProseProblem[] = [];
	// `true` for each line that is prose (not frontmatter, code or comment).
	const prose = lines.map(() => true);
	let i = 0;
	if (lines[0]?.trim() === "---") {
		prose[0] = false;
		for (i = 1; i < lines.length; i++) {
			prose[i] = false;
			if (lines[i]?.trim() === "---") {
				i++;
				break;
			}
		}
	}
	let fence: string | null = null;
	let comment = false;
	// Inside a template literal of the MDX (`code={\`…\`}`) spread over lines.
	let template = false;
	for (; i < lines.length; i++) {
		const line = lines[i] ?? "";
		if (template) {
			prose[i] = false;
			template = loneBackticks(line) % 2 === 0;
			continue;
		}
		const opener = FENCE.exec(line)?.[1];
		if (fence) {
			prose[i] = false;
			if (opener && opener[0] === fence[0] && opener.length >= fence.length)
				fence = null;
			continue;
		}
		if (opener) {
			fence = opener;
			prose[i] = false;
			continue;
		}
		if (comment || line.includes("<!--")) {
			prose[i] = false;
			comment =
				!line.includes("-->") ||
				line.lastIndexOf("<!--") > line.lastIndexOf("-->");
			continue;
		}
		if (loneBackticks(line) % 2 === 1) {
			// The line opens a template literal: its prose ends where it starts.
			template = true;
			lines[i] = line.slice(0, line.lastIndexOf("`"));
		}
	}

	const neighbour = (from: number, step: 1 | -1): number => {
		let j = from + step;
		while (j >= 0 && j < lines.length && prose[j] && lines[j]?.trim() === "")
			j += step;
		return j;
	};

	lines.forEach((line, n) => {
		if (!prose[n]) return;
		const text = proseOf(line);
		if (text.includes("—"))
			problems.push({
				line: n + 1,
				rule: "em-dash",
				message:
					"em dash (—) in the prose: use a comma, a colon, a period, parentheses or a hyphen",
			});
		if (/<Term[\s/>]/.test(text))
			problems.push({
				line: n + 1,
				rule: "term-tag",
				message:
					"<Term /> tag: write the word plainly, no new tag may be added",
			});
		if (rulesAroundHeadings && HEADING.test(line)) {
			for (const j of [neighbour(n, -1), neighbour(n, 1)]) {
				if (prose[j] && RULE.test(lines[j] ?? ""))
					problems.push({
						line: j + 1,
						rule: "rule-around-heading",
						message: `--- rule next to the heading of line ${n + 1}: remove it, the heading is enough`,
					});
			}
		}
	});
	return problems;
}
