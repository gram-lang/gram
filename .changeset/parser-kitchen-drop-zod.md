---
"@gram-lang/parser": minor
"@gram-lang/kitchen": minor
---

**Parser & Kitchen**: both packages no longer depend on `zod`. `compile(ast, { scaleFactor })` now refuses a factor that is not a positive, finite number with `InvalidFactorError` (the error the scaler already raises) instead of a `ZodError`; `Meta` and `CompilerOptions` are plain TypeScript types with the same shapes.
