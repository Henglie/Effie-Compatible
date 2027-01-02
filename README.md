# Effie Compatible

[简体中文](README.zh-CN.md) | [Introduction (Chinese)](介绍文章.md) | [Feature comparison (Chinese)](docs/effie-comparison.md) | [Effie shortcuts & markers reference (Chinese)](docs/effie-reference.md)

Effie input syntax and optional writing shortcuts for Obsidian. Standard formatting is saved as native Obsidian Markdown. `++comments++` keep their source markers and use custom rendering. Runs locally, with no network, account or telemetry.

## Writing appearance

- **Styled editing with visible Markdown** keeps `**`, `_`, `~~`, `==` and `++` alongside their text effects. Moving the caret does not hide or reveal tokens. Off by default; turning it off restores the previous editor mode.
- **Effie document palettes** provide 10 palettes verified against Effie Windows 7.6.1, with dedicated colors for bold, italic, strikethrough, highlights, comments and markers. Choose a fixed palette, follow host brightness, or keep the host theme. Only document panes are colored.
- **Links and images**: `[text](url)`, `[[note|alias]]` and autolinks render as text only; a plain click returns to the Markdown source for editing (right-click or Alt+click do the same), while Ctrl/Cmd+click opens the link in a new tab or browser; `![alt](image.png)` and `![[image.png|width]]` render as images and clicking an image returns to its source. Placing the caret inside the source also reveals it, and moving away restores the rendered form.
- **Tables and math**: GFM tables render as native tables with header alignment and inline formatting (bold, code, links); `$inline$` and `$$display$$` math render with the host MathJax engine. Clicking or right-clicking a table cell returns to the native Markdown table source with the caret on that cell, so you can select text and edit rows or columns like any Obsidian table. Formulas return to source on click or right-click. Currency such as `$5` and `$10`, code, escapes and properties stay literal.
- **Typewriter mode** centers typing and cursor navigation, with padding based on pane height. All three options are independent.

Open **Settings → Effie Compatible → Writing appearance**. Inline markers stay visible; horizontal rules, nested list bullets and clickable task checkboxes render normally. Toggling a task changes only its Markdown status character and is undoable. Reading view is unchanged. Callouts, fenced code blocks, blockquote markers, frontmatter, footnote definitions and tables inside quotes or lists still show source. Original pale markers and strikethrough colors have low contrast; use the host theme for higher readability. See the [appearance guide (Chinese)](docs/writing-appearance.md).

`0.0.9` restores native Obsidian table editing (clicking a cell focuses its source), makes links edit on click and open on Ctrl/Cmd+click, and makes `.effie` documents editable with auto-save and two-way Markdown conversion. `0.0.8` fixed community-review compatibility, `0.0.7` added `.effie` support. Table, math, link and image rendering plus structural-rendering fixes were added in `0.0.6`/`0.0.5`/`0.0.3`. Upgrading preserves existing settings and earlier releases remain available.

![Visible inline Markdown with rendered rules, lists and task controls](docs/screenshots/12-mixed-markdown.png)

## Screenshots

Live Preview with `==highlight==`, `++comment++`, a note callout and a fenced code block:

![Live Preview](docs/screenshots/01-live-preview.png)

Reading view:

![Reading view](docs/screenshots/04-reading-view.png)

The Effie shortcut preset in settings (on by default, each binding or the whole preset can be turned off):

![Effie shortcut preset](docs/screenshots/06-settings-shortcuts.png)

[docs/screenshots/](docs/screenshots/) contains the original eight examples plus visible-Markdown light/dark palettes and writing appearance settings. See the [introduction (Chinese)](介绍文章.md) and [appearance guide (Chinese)](docs/writing-appearance.md).

## Install and try

Version `0.0.9` is available from [GitHub Releases 0.0.9](https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.9). It is also listed in the Obsidian community plugin directory (search **Effie Compatible** in Settings → Community plugins → Browse).

1. Create `<vault>/.obsidian/plugins/effie-compatible/`.
2. Download `main.js`, `manifest.json` and `styles.css` from Release 0.0.9 into that folder (`LICENSE` and `NOTICE` are included too). Or build from source with `npm ci` and `npm run stage`, then copy the generated `build/effie-compatible` folder into `.obsidian/plugins/`.
3. Restart Obsidian and enable **Effie Compatible** under Settings → Community plugins.
4. Type `::highlight::` in a new note. It is saved as `==highlight==`.

Node.js is only needed for development. The installed plugin requires no network connection. See [CONTRIBUTING.md](CONTRIBUTING.md) for development and verification, and [release scope](docs/release.md) for distribution contents.

## Syntax

- A completed `::highlight::` becomes `==highlight==`.
- `%%` followed by a space at the start of a line inserts a visible `> [!note] 注释` callout (`Note` in the English UI).
- Two backticks followed by a space at the start of a line insert fenced code, with the cursor inside.
- `++comment++` stays in the file. Normal Live Preview reveals markers while editing; visible Markdown mode always shows them. Reading view uses custom styling. Same-line comments support nested Markdown such as bold.
- Headings, emphasis, strikethrough, lists, blockquotes and inline code use native Markdown.
- Type `/` at the start of a line or after whitespace for the formatting menu. Escape dismisses it without removing the slash.

Code, frontmatter, links, math, HTML, escapes and native hidden comments are protected. **Line-start `%% ` means a visible annotation when its conversion switch is enabled.** Disable “Convert annotations” to use native Obsidian hidden comments there.

Paste conversion is off by default. Enable it separately, or select existing text and run “Effie Compatible: Convert selected Effie syntax”. Conversion is undoable. Opening a note never normalizes existing text. Unclosed/crossed markers and ambiguous highlights containing `==` remain literal.

## Shortcuts

The **Effie shortcut preset is on by default**. Disable individual conflicting bindings, or turn the whole preset off, to get the previous keys back. Bindings only take priority inside the Markdown editor. The plugin does not rewrite Obsidian's hotkey configuration. Disabling a binding or unloading the plugin restores the host behavior.

The preset covers 29 editor and view actions: formatting, headings 1–6, lists, quotes, code, comments, annotations, clearing selected formatting, tables, links, existing vault images, footnotes, timestamps, redo, folding, sidebars, statistics and typewriter mode. Native Tab/Shift+Tab handle list indentation. The full binding list is shown in settings; Ctrl maps to Cmd on macOS. Every action also has an Obsidian command for manual hotkey assignment. See the [Effie shortcuts and private markers reference](docs/effie-reference.md) for every preset key and its mapping from Effie's Windows shortcut tables.

Examples: Ctrl+D strikethrough; Ctrl+Shift+M highlight; Ctrl+Alt+M comment; Ctrl+T table; Ctrl+K link; Ctrl+L clear selected formatting. New image attachments use Obsidian's normal paste/drag behavior. Statistics count the selection or whole source document. Typewriter mode keeps the input line near the editor center.

## Compatibility and limits

Targets the CodeMirror 6 editor in Obsidian 1.5.0+. See [development notes](CONTRIBUTING.md) for the actually tested host. The legacy editor is outside the scope. Mobile input and commands are intended to work but have not been tested on physical devices; macOS/Linux keyboard behavior has not been tested on those systems.

`.effie` files in the vault open in an editable Markdown view with decoded text, tables and inline `media/` image previews. Edits auto-save back into the same `.effie` about 0.9 s after typing stops (Ctrl+S saves immediately); multiple sheets switch from the header, and untouched sheets plus all media are preserved. Use the command palette, file context menu or the view button to run **Convert .effie to Markdown** or **Export Markdown to .effie** both ways: `![img:…]`, `![lnk:…]` and `![tbl:…]` are decoded, `media/` images are extracted by SHA-256 into the configured attachment folder (default `_attachments/effie`) and referenced by relative paths, and Markdown images are packed back into `media/` (existing media names are reused, new images never overwrite them). Remote image URLs are never downloaded. Mind maps, AI, EffieSheet and Effie-specific exports remain outside this plugin; see the [Effie feature comparison](docs/effie-comparison.md). Native Markdown remains usable without the plugin; comments then appear as literal `++comment++`.

## Changes and license

`0.0.9` restores native table editing, switches links to click-to-edit with Ctrl/Cmd+click to open, and makes `.effie` documents editable with auto-save and two-way conversion; `0.0.8` fixed review compatibility; `0.0.7` added `.effie` support; `0.0.6` added table and math rendering in visible-Markdown mode; `0.0.5` added links, wikilinks, autolinks, images and image embeds with source editing. Earlier releases remain available. See [CHANGELOG.md](CHANGELOG.md).

Copyright 2026 Henglie. Licensed under [Apache-2.0](LICENSE); third-party licenses are in [NOTICE](NOTICE). This is an independent compatibility plugin and is not affiliated with Effie.

References: [Effie syntax](https://blog.effie.co/effie-标记语法快速入门/), [Effie Windows tutorial](https://blog.effie.co/effie-tutorial-win/).
