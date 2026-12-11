# @gram-lang/docs

The Gram documentation site and browser playground: [gram-lang.org](https://gram-lang.org). Built with [Astro](https://astro.build) + [Starlight](https://starlight.astro.build), with a Vue-based playground island.

## Structure

```text
src/
├── components/       # Astro components (homepage, DocsHome, ChangelogPage, Sidebar, overrides)
│   └── playground/    # Vue playground: editor, output panes, options
├── content/
│   ├── docs/          # Starlight docs collection (EN at docs/docs/**, FR at docs/fr/docs/**)
│   └── blog/          # Blog posts (en/, fr/)
├── data/              # Structured content: homepage copy, terms, blog topics, API reference data
├── layouts/           # Layout.astro — shared shell for non-Starlight pages (home, blog, playground)
├── lib/               # Shared utilities (changelog/release loaders, head scripts, FR/EN resolution)
├── pages/             # Astro routes; fr/ mirrors the English tree
└── styles/            # global.css and starlight/layers.css
```

Routing: Starlight docs live under `/docs/**` and `/fr/docs/**` (not at the root) purely via content-collection file layout, so they don't collide with the Astro-native homepage at `/`.

## Commands

Run from this directory, or via `turbo`/`bun run --filter=@gram-lang/docs <script>` from the repo root:

| Command             | Action                                                    |
| :------------------ | :--------------------------------------------------------- |
| `bun dev`           | Start the dev server at `localhost:4321`                   |
| `bun run build`     | Build the static site to `./dist/`, then check bundle size |
| `bun run preview`   | Preview the production build locally                       |
| `bun run typecheck` | Run `astro check` and `vue-tsc`                            |

No environment variables are required — the site builds fully statically, with no runtime secrets.

## Checked examples

The code blocks of the docs (EN and FR) are checked against the packages of the branch, by `src/lib/code-examples.test.ts` and by `bun run docs:examples` from the repo root. The checks read the packages' `dist/`: run `bun run build` after changing a package.

| Block | Checked against | Attributes |
| :---- | :-------------- | :--------- |
| ```` ```json ```` | The output of a pipeline stage | `from` (a ```` ```gram ```` block `id` of the page, or a file of `public/`), `stage` (`ast`, `compiled`, `analyzed`, `plan`), `path` to pick a part; kitchen settings such as `serve`, `tz`, `now`, `stock` |
| ```` ```markdown ````, ```` ```md ````, ```` ```text ```` | A slice of a view of the renderer | `from`, `view`, and any view setting of the registry (`miseEnPlace="upfront"`) |
| Shell (`bash`, `sh`, `shell`, `console`, `zsh`), and inline code spans that start with `gram` | The commands and options of `describeCommands()` (`@gram-lang/cli`) | None; option values are not checked |
| TypeScript and JavaScript | The packages, subpaths and exports of `@gram-lang/*` (their `.d.ts`) | `deprecated="name other"` for each `@deprecated` API the block shows on purpose |

Any block can opt out with `check="off" reason="…"` (a shape written by hand, an old form, the output of another tool). The details of each attribute are in the header comments of `src/lib/doc-examples.ts`, `cli-examples.ts` and `ts-imports.ts`.

The commands and imports of the root `README.md` and of `packages/*/README.md` are checked too (the list is `READMES` in `src/lib/doc-examples.ts`). Forgejo, GitHub and npm read only the first word after the opening backticks, so the attributes stay invisible there.

```bash
bun run docs:examples             # list the blocks that differ
bun run docs:examples --update    # rewrite JSON blocks and previews with the real output
bun run docs:examples <filter>    # only the pages whose path contains <filter> ("homepage", "README")
```

`--update` never fixes a command or an import: those need a person. Review the result with `git diff`.

## Notes

- `astro`/`@astrojs/starlight`/`@astrojs/vue`/`@astrojs/mdx`/`@astrojs/markdown-remark` are pinned to the current stable range in `package.json` (`astro` `^7.4.x` / Starlight `^0.43.x`); keep them on `^7.1.x`/Starlight `^0.41.x` or later — `astro@7.0.2`'s dev server is broken in this hoisted Bun monorepo (fixed in `7.1.5`).
- `scripts/check-bundle-size.mjs` enforces a size budget on the playground's JS chunk (CodeMirror 6 + Shiki, self-hosted); raise the budget deliberately in that file if a change legitimately grows it.
- `scripts/vendor-starlight-tokens.ts` and `scripts/generate-llms-full.ts` run as `prebuild` steps (syncing Starlight tokens and regenerating `public/llms-full.txt`/`llms.txt`).
