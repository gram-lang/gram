# @gram-lang/format

[![npm](https://img.shields.io/npm/v/@gram-lang/format?color=cb3837&style=flat-square)](https://www.npmjs.com/package/@gram-lang/format)
[![License: GPL v3](https://img.shields.io/badge/License-GPL_v3-blue?style=flat-square)](https://www.gnu.org/licenses/gpl-3.0)

*Part of the [Gram monorepo](https://git.gram-lang.org/gram-lang/gram) · [Documentation](https://gram-lang.org/docs/)*

Canonical `.gram` source formatter, shared by the CLI (`gram format`) and the Language Server (`Format on Save`).

## Installation

```bash
npm install @gram-lang/format
# or
bun add @gram-lang/format
```

## Usage

```typescript
import { formatGram, hasChanges, listChanges } from '@gram-lang/format';

const unformatted = `
---
title: 'Crepes'
---

## Batter

Mix @flour{ 200.0g }  and  @milk{200ml}.
`;

const { content, changes } = formatGram(unformatted);

if (hasChanges(changes)) {
  for (const { rule, count } of listChanges(changes)) {
    console.log(`${rule}: ${count}`);
  }
  console.log('Formatted content:\n', content);
}
```

A caller that already holds the source's AST (an editor keeps one per open document) can pass it, `formatGram(source, { ast })`, to skip the formatter's own parse; the output is the same. Since 1.7.0.

## Structure and rules

- `src/index.ts`: exports `formatGram`, `hasChanges`, and `listChanges` (`summarizeChanges` is deprecated since 1.7.0).

Formatting rules enforced across `.gram` files (preserving frontmatter boundaries and target state text inside `={...}`):

1. Ingredient IDs keep their case (`@Carambar` stays `@Carambar`: the case is the displayed name; `lowercasedIds` is always `0`)
2. Remove space between `@id` and `{` (`@ing {10g}` → `@ing{10g}`)
3. Trim spaces inside braces (`{ 10g }` → `{10g}`)
4. Remove trailing decimal zeros after a point or comma (`{500.0g}` → `{500g}`, `{1,50}` → `{1,5}`, leaving `{1,000}` intact)
5. Normalize spacing around `+`/`-` in compound quantities (`{1 cup+2 tbsp}` → `{1 cup + 2 tbsp}`)
6. Normalize temperature unit spacing (`{180 °C}` → `{180°C}`)
7. Normalize composite ingredient separator spacing (`<@`)
8. Normalize arrow declaration spacing (`->&name{}`)
9. Normalize section header spacing (`## Header`)
10. Convert tabs to 4 spaces
11. Trim trailing whitespace line by line
12. Collapse consecutive blank lines to a single blank line
13. Ensure a single trailing newline at end of file

## License

Licensed under the [GPL-3.0-or-later](./LICENSE) license, with the Gram [output exception](./LICENSE-EXCEPTIONS.md).
