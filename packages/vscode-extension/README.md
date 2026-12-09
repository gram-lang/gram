# Gram - Recipe Language

[![VS Code Marketplace](https://vsmarketplacebadges.dev/version-short/gram-lang.gram-lang.svg?style=flat-square&color=007acc)](https://marketplace.visualstudio.com/items?itemName=gram-lang.gram-lang)
[![Open VSX](https://img.shields.io/open-vsx/v/gram-lang/gram-lang?label=Open%20VSX&color=a60ee5&style=flat-square)](https://open-vsx.org/extension/gram-lang/gram-lang)
[![License: GPL v3](https://img.shields.io/badge/License-GPL_v3-blue?style=flat-square)](https://www.gnu.org/licenses/gpl-3.0)

*Part of the [Gram monorepo](https://git.gram-lang.org/gram-lang/gram) · [Documentation](https://gram-lang.org/docs/) · [Playground](https://gram-lang.org/play)*

Editor support for the [Gram](https://gram-lang.org) recipe DSL in VS Code and Open VSX editors (VSCodium, Cursor, Windsurf, Positron). Bundles [`@gram-lang/language-server`](https://www.npmjs.com/package/@gram-lang/language-server) with real-time diagnostics, autocomplete, canonical formatting, and side-by-side Live Preview and Run Sheet views. Nothing else to install.

![Gram Live Preview side by side with a .gram recipe, recalculating quantities and nutrition live](https://gram-lang.org/media/vscode-live-preview.gif)

## Features

- **Live Preview (`Gram: Live Preview`)**: side-by-side rendered recipe with ingredients, calculated quantities, baker's percentages, and nutrition (`Gram: Macros` jumps to the table). **Scale and stock** controls at the top let you change portions, scale factor, a target ingredient weight, the baker's reference, or already-made `@use` imports for the current sitting without editing the file.
- **Run Sheet (`Gram: Run Sheet`)**: day-by-day kitchen plan showing each visit to the kitchen, what to take out, and background rests. Set a **Served at** time (using `timezone` and `availability` from `.gram/config.yaml`) or use **When to serve?** to find serving times that fit your schedule.
- **Views and inspectors (`Gram: Show View...`)**: open any view (recipe, run sheet) or technical inspector (composed AST, compiled JSON as text or an interactive tree). Open panels follow the active `.gram` editor, update live, and keep their last valid rendering under a banner while the recipe has errors.
- **Diagnostics and refactoring**: real-time syntax and semantic checks (missing references, unused declarations, circular `@use` imports), symbol rename (`F2` across references, percentages, and unit ratios), go to definition, find references, document outline, and folding.
- **Autocomplete and hover**: suggestions for ingredients from your local YAML database, units, cookware, intermediate references, and `@use` paths; hover info for nutrition, scaled quantities, duration breakdowns, and unit ratios.
- **Formatting, quick fixes and hints**: canonical formatting (`Format Document` / `Format on Save` via [`@gram-lang/format`](https://www.npmjs.com/package/@gram-lang/format)), quick fixes, volume-to-mass conversions, total-time inlay hints, and CodeLens actions.
- **Offline and deterministic**: the bundled language server runs locally with no network calls and no AI.

### Run sheet and serving times

![Gram Run Sheet view recalculating kitchen visits and rests when choosing a serving time](https://gram-lang.org/media/vscode-run-sheet.gif)

### Autocomplete, hover and diagnostics

![Gram language server providing autocomplete, hover tooltips, diagnostics, and inlay hints in VS Code](https://gram-lang.org/media/vscode-lsp.gif)

## Installation

- **VS Code**: install **Gram - Recipe Language** from the Extensions view (`Ctrl+Shift+X` / `Cmd+Shift+X`) or the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=gram-lang.gram-lang).
- **VSCodium, Cursor, Windsurf, Positron**: install from [Open VSX](https://open-vsx.org/extension/gram-lang/gram-lang).

## Settings

The `gram.*` settings control what the preview and run sheet display, using the same values and defaults as the CLI and the Playground:

- **Display and scheduling**: `gram.miseEnPlace`, `gram.rests`, `gram.comments`, `gram.stepQuantities`, `gram.nutritionBasis`, `gram.bakersMathOnly`, `gram.timeFormat`.
- **Analysis and database**: `gram.ingredientDatabase.path`, `gram.bakersMath`, `gram.massStandardization`, `gram.yieldCalculation`, `gram.nutritionEstimation`.

Changes apply immediately to every open recipe. Project-level `timezone`, `availability`, and `database` settings are read from `.gram/config.yaml`. See the [VS Code extension documentation](https://gram-lang.org/docs/reference/tooling/vscode-extension/) for full details.

## Building from source

1. Clone the [Gram monorepo](https://git.gram-lang.org/gram-lang/gram) and move to the repository root.
2. Install dependencies and build all packages with [Bun](https://bun.sh):
   ```bash
   bun install
   bun run build
   ```
3. Package the extension with `vsce` (`npm install -g @vscode/vsce` if needed):
   ```bash
   cd packages/vscode-extension
   vsce package
   ```
4. In VS Code, open the Extensions view (`Ctrl+Shift+X` / `Cmd+Shift+X`), click `...` at the top right, select **Install from VSIX...**, and pick the generated `.vsix` file.

## Issues and license

Bug reports and feature requests are tracked on [Forgejo](https://git.gram-lang.org/gram-lang/gram/issues).

Licensed under the [GPL-3.0-or-later](https://git.gram-lang.org/gram-lang/gram/src/branch/main/LICENSE) license, with the Gram [output exception](https://git.gram-lang.org/gram-lang/gram/src/branch/main/LICENSE-EXCEPTIONS.md).
