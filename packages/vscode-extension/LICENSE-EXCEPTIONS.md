# Gram license exceptions and asset licenses

Gram is licensed under the GNU General Public License, version 3 or later (`GPL-3.0-or-later`). The full license text is in [LICENSE](./LICENSE).

## Output exception (GPLv3 Section 7)

As a special exception under Section 7 of the GNU General Public License, version 3, the output produced by running Gram (`@gram-lang/parser`, `@gram-lang/modules`, `@gram-lang/kitchen`, `@gram-lang/scheduler`, `@gram-lang/analyzer`, `@gram-lang/i18n`, `@gram-lang/renderer`, `@gram-lang/format`, `@gram-lang/cli`, `@gram-lang/language-server`, and the VS Code extension) on your `.gram` recipe files is not covered by the GPL merely because templates, markup, labels (including localized strings from `@gram-lang/i18n`), inline styles, or icons from Gram are copied into that output.

This covers compiled or analyzed JSON, HTML (`toHTML`, `runSheetToHTML`), print HTML (`toPrintHTML`, `runSheetToPrintHTML`), Markdown, plain text, run sheets, and formatted `.gram` files. You may use, publish, distribute, and license your recipes and their generated outputs under any terms of your choice, including commercial or proprietary terms.

If you modify Gram itself, you may extend this exception to your version of Gram, or you may remove it when conveying modified versions as permitted by Section 7 of the GPLv3.

## Browser-facing stylesheets (MIT)

The default stylesheets shipped by `@gram-lang/renderer` (`dist/gram.css`, `gantt.css`, `src/shared/tokens.css`, `src/shared/base.css`, `src/shared/tooltip.css`, `src/shared/print.css`, and each view's `screen.css` and `print.css`) are licensed separately under the **MIT License** (see [LICENSE-MIT](./LICENSE-MIT)).

Sites and applications that serve, bundle, or minify these stylesheets alongside their own CSS may do so under the MIT License without incurring GPL obligations on the rest of the site.

## Third-party icons

The default SVG icon paths embedded in `@gram-lang/renderer` (`src/shared/icons.ts`) are derived from [Phosphor Icons](https://phosphoricons.com/), Copyright (c) 2020 Phosphor Icons, licensed under the MIT License.
