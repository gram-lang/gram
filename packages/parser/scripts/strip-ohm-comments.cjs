/**
 * Drops the comments (`// ...` and `/* ... *\/`) of an Ohm grammar, its
 * blank lines and the blanks around each line, so the grammar shipped in
 * `src/grammar-content.ts` weighs less in every bundle. Ohm ignores blanks
 * between tokens, so the rules stay exactly the same. A quoted literal is
 * copied as is: the grammar holds `"//"` and `"/*"`, which open no comment.
 */
function stripOhmComments(source) {
	let out = "";
	let i = 0;
	while (i < source.length) {
		const c = source[i];
		if (c === '"') {
			// A literal, escapes included (`"\""`), up to its closing quote.
			let j = i + 1;
			while (j < source.length && source[j] !== '"') {
				j += source[j] === "\\" ? 2 : 1;
			}
			out += source.slice(i, j + 1);
			i = j + 1;
		} else if (source.startsWith("//", i)) {
			const end = source.indexOf("\n", i);
			i = end === -1 ? source.length : end;
		} else if (source.startsWith("/*", i)) {
			const end = source.indexOf("*/", i + 2);
			if (end === -1) throw new Error("Unclosed /* comment in the grammar");
			// A blank keeps the tokens on each side of the comment apart.
			out += " ";
			i = end + 2;
		} else {
			out += c;
			i++;
		}
	}
	return out
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== "")
		.join("\n");
}

module.exports = { stripOhmComments };
