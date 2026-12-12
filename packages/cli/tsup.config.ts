import { readFile, writeFile } from 'node:fs/promises'
import { defineConfig } from 'tsup'

// One build for both entries, so the command chunks that `index.js` runs and
// `describeCommands()` (lib.js) reads are shared, not bundled twice.
export default defineConfig({
  entry: ['src/index.ts', 'src/lib.ts'],
  format: ['esm'],
  tsconfig: '../../tsconfig.build.json',
  dts: { entry: 'src/lib.ts', compilerOptions: { types: ['node'] } },
  clean: true,
  // `banner` would stamp every chunk: only the binary needs the shebang.
  async onSuccess() {
    const bin = 'dist/index.js'
    const code = await readFile(bin, 'utf8')
    if (!code.startsWith('#!')) await writeFile(bin, `#!/usr/bin/env node\n${code}`)
  },
})
