# @gram-lang/analyzer

[![npm](https://img.shields.io/npm/v/@gram-lang/analyzer?color=cb3837&style=flat-square)](https://www.npmjs.com/package/@gram-lang/analyzer)
[![License: GPL v3](https://img.shields.io/badge/License-GPL_v3-blue?style=flat-square)](https://www.gnu.org/licenses/gpl-3.0)

*Part of the [Gram monorepo](https://git.gram-lang.org/gram-lang/gram) · [Documentation](https://gram-lang.org/docs/)*

Physical and nutritional analysis module for the [Gram](https://gram-lang.org) recipe DSL. Takes a compiled recipe from `@gram-lang/kitchen` and enriches it with calculated masses, waste yield scaling, database-dependent unit ratios, compound quantity sums, macronutrient estimations, and semantic recipe diffing.

## Installation

```bash
npm install @gram-lang/analyzer
# or
bun add @gram-lang/analyzer
```

## Usage

```javascript
import { getAST } from '@gram-lang/parser';
import { compile } from '@gram-lang/kitchen';
import { analyze } from '@gram-lang/analyzer';

// 1. Compile AST
const ast = getAST('## Salad\n\nAdd @avocado{1} and @lemon juice{1tbsp}.');
const compiled = compile(ast);

// 2. Define/Load Ingredient Database
const database = {
  avocado: {
    name: 'avocado',
    physical: { unit_weight: 150, yield: 0.70 } // 30% waste (peel, pit)
  },
  'lemon-juice': {
    name: 'lemon juice',
    physical: { density: 1.01 } // 1.01 g/ml
  }
};

// 3. Analyze
const analysisResult = analyze(compiled, database, {
  enableMassStandardization: true,
  enableYieldCalculation: true,
  enableNutritionalEstimation: false,
  enableBakersMath: true
});

console.log(analysisResult.result.metrics.totalMass);
console.log(analysisResult.result.shopping_list); // Purchasing mass auto-calculated
```

## Structure

- `src/index.ts`: main entry point orchestrating enrichment of sections, steps, and shopping lists.
- `src/mass_standardization.ts`: resolves count and volume quantities to grams (`g`), including yield-scaled purchase weights.
- `src/nutrition.ts`: sums macros and calories per serving and per 100g.
- `src/metrics.ts`: computes global mass metrics and warnings.
- `src/ingredient_db.ts`: database lookup maps and validation.
- `src/shopping_aggregation.ts`: aggregates analyzed quantities into the final shopping list.
- `src/diff.ts`: computes semantic diffs between two analyzed recipes, including default schedule timings.
- `src/nutrients.ts`: supported nutrients and their units.
- `src/usage_selection.ts`: resolves which item usages count toward mass and nutrition totals.
- `src/schemas.ts`: Zod schemas for analyzer options and ingredient database entries, and `validateIngredientDatabase` (also served as the `@gram-lang/analyzer/schemas` subpath).
- `src/options.ts`: the zod-free guard `analyze()` runs on its options.

## License

Licensed under the [GPL-3.0-or-later](./LICENSE) license, with the Gram [output exception](./LICENSE-EXCEPTIONS.md).
