import { getAST } from "@gram-lang/parser";
import { compile } from "@gram-lang/kitchen";
import { formatGram } from "@gram-lang/format";
const cases = process.argv.slice(2).map((s) => JSON.parse(s));
for (const src of cases) {
	const out = formatGram(src).content;
	const w = (s: string) => compile(getAST(s)).warnings.map((x) => x.code).join(",");
	console.log(JSON.stringify(src), "|", w(src), "→", w(out));
}
