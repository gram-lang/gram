import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
import { defineConfig } from 'tsup'

// The stylesheets imported as text (`print.css`, the inspectors') go into the
// bundle minified: they weigh less in every host, the playground first. tsup
// loads every `.css` itself, so its `injectStyle` hook writes the module: the
// stylesheet read again from its file, minified, as the default export. The
// leading SPDX comment is kept as written, which minifying would drop.
async function minifiedCssModule(_css: string, path: string) {
  const source = await readFile(path, 'utf8')
  const spdx = source.match(/^\/\* SPDX-License-Identifier: [^*]+\*\/\n/)?.[0] ?? ''
  const { code } = await transform(source, { loader: 'css', minify: true })
  return `export default ${JSON.stringify(spdx + code)}`
}

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  tsconfig: '../../tsconfig.build.json',
  injectStyle: minifiedCssModule,
})
