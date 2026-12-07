import { defineConfig } from 'tsup'

// Three entries: the root export (everything) and two subpaths that never
// import each other, `./units` (domain logic) and `./locales` (dictionaries).
export default defineConfig({
  entry: {
    index: 'src/index.ts',
    units: 'src/entries/units.ts',
    locales: 'src/entries/locales.ts',
  },
  format: ['esm'],
  dts: true,
  tsconfig: '../../tsconfig.build.json',
})
