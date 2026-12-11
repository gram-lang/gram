/**
 * The `@gram-lang/*` imports of the TypeScript blocks of the docs, checked
 * against the `.d.ts` of the packages' `dist/`: every package, subpath and
 * exported name must exist. Only the `import … from` and `export … from`
 * declarations are compiled, each on its own (a block may show a before and an
 * after that import the same name); the rest of the block is not.
 *
 * A block that imports a deprecated API (its JSDoc tag) says so, with the names it
 * means to show: `deprecated="toGanttHTML attachGanttInteractivity"`. A name
 * imported without being declared fails, and so does a declared name that is
 * not (or no longer) deprecated. `check="off" reason="..."` skips the block.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import {
	CONTENT_DIR,
	docPages,
	type Lang,
	READMES,
	readReadme,
} from "./doc-examples";
import { extractFences, type Fence } from "./json-excerpt";

/** The languages of a TypeScript or JavaScript block. */
export const TS_LANGS: ReadonlySet<string> = new Set([
	"typescript",
	"ts",
	"tsx",
	"javascript",
	"js",
	"jsx",
	"mjs",
]);

const SCOPE = "@gram-lang/";

/** An `import … from "@gram-lang/…"` or `export … from` of a block. */
export interface DocImport {
	/** Line of the declaration in the page, from 1. */
	line: number;
	/** The declaration as written. */
	text: string;
}

/** A block of a page and its `@gram-lang/*` imports. */
export interface ImportBlock {
	/** The page (or README), for messages. */
	page: string;
	fence: Fence;
	imports: DocImport[];
	/** The names of the `deprecated="..."` attribute. */
	deprecated: string[];
}

function sourceFile(name: string, text: string): ts.SourceFile {
	return ts.createSourceFile(
		name,
		text,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX,
	);
}

/** The `@gram-lang/*` import and export declarations of a block's body. */
export function blockImports(body: string, firstLine: number): DocImport[] {
	const file = sourceFile("block.tsx", body);
	const imports: DocImport[] = [];
	for (const statement of file.statements) {
		if (
			!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))
		)
			continue;
		const specifier = statement.moduleSpecifier;
		if (!specifier || !ts.isStringLiteral(specifier)) continue;
		if (!specifier.text.startsWith(SCOPE)) continue;
		const { line } = file.getLineAndCharacterOfPosition(
			statement.getStart(file),
		);
		imports.push({ line: firstLine + line, text: statement.getText(file) });
	}
	return imports;
}

/** The blocks of a page that import from `@gram-lang/*`, but not `check="off"`. */
export function importBlocks(page: string, fences: Fence[]): ImportBlock[] {
	const blocks: ImportBlock[] = [];
	for (const fence of fences) {
		if (!TS_LANGS.has(fence.lang) || fence.attrs.check === "off") continue;
		const imports = blockImports(fence.body, fence.line + 1);
		const deprecated = (fence.attrs.deprecated ?? "")
			.split(/[\s,]+/)
			.filter(Boolean);
		if (imports.length > 0 || deprecated.length > 0) {
			blocks.push({ page, fence, imports, deprecated });
		}
	}
	return blocks;
}

/** Where the declarations are compiled from: the packages resolve as for the docs. */
const VIRTUAL_DIR = join(
	dirname(fileURLToPath(import.meta.url)),
	"__doc-imports__",
);

const OPTIONS: ts.CompilerOptions = {
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	target: ts.ScriptTarget.ES2022,
	jsx: ts.JsxEmit.Preserve,
	noEmit: true,
	skipLibCheck: true,
	types: [],
};

/** The names a declaration brings in, as `[name as written, node]`. */
function importedNames(
	statement: ts.Statement,
): { name: string; node: ts.Identifier }[] {
	const names: { name: string; node: ts.Identifier }[] = [];
	if (ts.isImportDeclaration(statement)) {
		const clause = statement.importClause;
		if (clause?.name) names.push({ name: clause.name.text, node: clause.name });
		const bindings = clause?.namedBindings;
		if (bindings && ts.isNamedImports(bindings)) {
			for (const element of bindings.elements) {
				const imported = element.propertyName ?? element.name;
				if (ts.isIdentifier(imported)) {
					names.push({ name: imported.text, node: element.name });
				}
			}
		}
	} else if (
		ts.isExportDeclaration(statement) &&
		statement.exportClause &&
		ts.isNamedExports(statement.exportClause)
	) {
		for (const element of statement.exportClause.elements) {
			const exported = element.propertyName ?? element.name;
			if (ts.isIdentifier(exported) && ts.isIdentifier(element.name)) {
				names.push({ name: exported.text, node: element.name });
			}
		}
	}
	return names;
}

function isDeprecated(checker: ts.TypeChecker, node: ts.Identifier): boolean {
	let symbol = checker.getSymbolAtLocation(node);
	if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
		symbol = checker.getAliasedSymbol(symbol);
	}
	if (!symbol || symbol.flags & ts.SymbolFlags.Alias) return false;
	return symbol.getJsDocTags(checker).some((tag) => tag.name === "deprecated");
}

const REMOVED_HINT =
	'; if the API was removed, drop the block or mark it check="off" reason="..."';

/**
 * What is wrong with the imports of each block, as `page:line problem`, in
 * the order of the blocks. One TypeScript program compiles them all.
 */
export function checkImports(blocks: ImportBlock[]): string[][] {
	const files = new Map<
		string,
		{ text: string; block: number; doc: DocImport }
	>();
	blocks.forEach((block, b) => {
		block.imports.forEach((doc, i) => {
			files.set(join(VIRTUAL_DIR, `b${b}-${i}.tsx`), {
				text: `${doc.text}\nexport {};\n`,
				block: b,
				doc,
			});
		});
	});

	const host = ts.createCompilerHost(OPTIONS);
	const { fileExists, readFile, getSourceFile } = host;
	host.fileExists = (name) => files.has(name) || fileExists.call(host, name);
	host.readFile = (name) => files.get(name)?.text ?? readFile.call(host, name);
	host.getSourceFile = (name, version, ...rest) => {
		const file = files.get(name);
		return file
			? sourceFile(name, file.text)
			: getSourceFile.call(host, name, version, ...rest);
	};
	const program = ts.createProgram([...files.keys()], OPTIONS, host);
	const checker = program.getTypeChecker();

	const problems: string[][] = blocks.map(() => []);
	/** Per block, the declared names met in its imports, deprecated or not. */
	const seen = blocks.map(() => new Map<string, boolean>());
	for (const [name, { block: b, doc }] of files) {
		const block = blocks[b]!;
		const at = `${block.page}:${doc.line}`;
		const file = program.getSourceFile(name)!;
		const diagnostics = [
			...program.getSyntacticDiagnostics(file),
			...program.getSemanticDiagnostics(file),
		];
		for (const d of diagnostics) {
			const message = ts.flattenDiagnosticMessageText(d.messageText, " ");
			const declaredGone =
				(d.code === 2305 || d.code === 2724) &&
				block.deprecated.some((n) => message.includes(`'${n}'`));
			problems[b]!.push(
				`${at} TS${d.code} ${message}${declaredGone ? REMOVED_HINT : ""}`,
			);
		}
		for (const { name: imported, node } of importedNames(file.statements[0]!)) {
			const deprecated = isDeprecated(checker, node);
			if (block.deprecated.includes(imported)) {
				seen[b]!.set(imported, deprecated || seen[b]!.get(imported) === true);
			} else if (deprecated) {
				problems[b]!.push(
					`${at} ${imported} is deprecated: show its replacement, or declare it with deprecated="${imported}" on the block`,
				);
			}
		}
	}
	blocks.forEach((block, b) => {
		const at = `${block.page}:${block.fence.line}`;
		for (const name of block.deprecated) {
			const state = seen[b]!.get(name);
			if (state === undefined) {
				problems[b]!.push(
					`${at} deprecated="${name}": the block does not import ${name}`,
				);
			} else if (!state && !problems[b]!.some((p) => p.includes(`'${name}'`))) {
				problems[b]!.push(
					`${at} deprecated="${name}": ${name} is not deprecated, remove it from the attribute`,
				);
			}
		}
	});
	return problems;
}

/** The import blocks of every page of the docs, with their language. */
export function collectImportBlocks(): (ImportBlock & { lang: Lang })[] {
	return docPages().flatMap(({ page, lang }) =>
		importBlocks(
			page,
			extractFences(readFileSync(join(CONTENT_DIR, page), "utf-8")),
		).map((block) => ({ ...block, lang })),
	);
}

/** The import blocks of every README of `READMES`. */
export function collectReadmeImportBlocks(): ImportBlock[] {
	return READMES.flatMap((page) =>
		importBlocks(page, extractFences(readReadme(page))),
	);
}
