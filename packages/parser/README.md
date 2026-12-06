# @gram-lang/parser

[![npm](https://img.shields.io/npm/v/@gram-lang/parser?color=cb3837&style=flat-square)](https://www.npmjs.com/package/@gram-lang/parser)
[![License: GPL v3](https://img.shields.io/badge/License-GPL_v3-blue?style=flat-square)](https://www.gnu.org/licenses/gpl-3.0)

*Part of the [Gram monorepo](https://git.gram-lang.org/gram-lang/gram) · [Documentation](https://gram-lang.org/docs/)*

Ohm.js parser for the [Gram](https://gram-lang.org) recipe DSL. Strictly limited to converting `.gram` source text into a typed Recipe AST.

## Installation

```bash
npm install @gram-lang/parser
# or
bun add @gram-lang/parser
```

## Usage

The package exports `getAST()` to convert Gram source strings into a typed Recipe AST.

```javascript
import { getAST } from '@gram-lang/parser';

const source = `
## My Recipe

Mix @flour{200g} and @water{100ml}.
`;

try {
  const ast = getAST(source);
  console.log(JSON.stringify(ast, null, 2));
} catch (e) {
  console.error('Parsing error:', e.message);
}
```

## Structure

- `src/index.ts`: orchestrates parsing and Ohm semantics to AST conversions (`getAST`, `GramParseError`).
- `src/types.ts`: typed AST node definitions.
- `src/guards.ts`: type guards for AST nodes.
- `src/numbers.ts`: number, mixed fraction, and decimal comma/point parsers.
- `src/schemas.ts`: Zod schemas for AST structures.
- `grammar.ohm`: Ohm.js grammar defining the Gram language syntax.

## License

Licensed under the [GPL-3.0-or-later](./LICENSE) license, with the Gram [output exception](./LICENSE-EXCEPTIONS.md).
