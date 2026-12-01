---
"@gram-lang/language-server": minor
"@gram-lang/cli": minor
---

**Language Server & CLI**: Standalone `gram-language-server` binary and `gram lsp` command for any LSP editor (Neovim, Helix, Emacs, Zed, Sublime Text), with `initializationOptions: { views: false }` to disable preview rendering in editors without side panels.

**Deprecated**
  - `@gram-lang/language-server`: Omitting `initializationOptions.views` to receive legacy `gram/previewUpdated` notifications will be removed in 2.0.0. Pass `views: true` or `views: false` explicitly.
