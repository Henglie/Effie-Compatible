# Effie Compatible

[简体中文](README.md)

Effie input syntax and optional writing shortcuts for Obsidian. Standard formatting is saved as native Obsidian Markdown. `++comments++` keep their source markers and use custom rendering. Runs locally.

## Install and try

This is a local test build, not a published community plugin.

1. Build from source with `npm ci` and `npm run stage`.
2. Copy the generated `build/effie-compatible` folder into your vault's `.obsidian/plugins/`.
3. Enable **Effie Compatible** under Settings → Community plugins.
4. Type `::highlight::` in a new note. It is saved as `==highlight==`.

Node.js is only needed for development. The installed plugin requires no network connection. See [CONTRIBUTING.md](CONTRIBUTING.md) for development and verification, and [release scope](docs/release.md) for distribution contents.

## Syntax

- A completed `::highlight::` becomes `==highlight==`.
- `%%` followed by a space at the start of a line inserts a visible native `> [!note]` callout.
- Two backticks followed by a space at the start of a line insert fenced code, with the cursor inside.
- `++comment++` stays in the file. Live Preview and Reading view style the comment; editing reveals its markers. Same-line comments support nested Markdown such as bold.
- Headings, emphasis, strikethrough, lists, blockquotes and inline code use native Markdown.
- Type `/` at the start of a line or after whitespace for the formatting menu. Escape dismisses it without removing the slash.

Code, frontmatter, links, math, HTML, escapes and native hidden comments are protected. **Line-start `%% ` means a visible annotation when its conversion switch is enabled.** Disable “Convert annotations” to use native Obsidian hidden comments there.

Paste conversion is off by default. Enable it separately, or select existing text and run “Effie Compatible: Convert selected Effie syntax”. Conversion is undoable. Opening a note never normalizes existing text. Unclosed/crossed markers and ambiguous highlights containing `==` remain literal.

## Shortcuts

The **Effie shortcut preset is on by default**. Disable individual conflicting bindings, or turn the whole preset off, to get the previous keys back. Bindings only take priority inside the Markdown editor. The plugin does not rewrite Obsidian's hotkey configuration. Disabling a binding or unloading the plugin restores the host behavior.

The preset covers formatting, headings 1–6, lists, quotes, code, comments, annotations, clearing selected formatting, tables, links, existing vault images, footnotes, timestamps, folding, sidebars, statistics and typewriter mode. Native Tab/Shift+Tab handle list indentation. The full binding list is shown in settings; Ctrl maps to Cmd on macOS. Every action also has an Obsidian command for manual hotkey assignment.

Examples: Ctrl+D strikethrough; Ctrl+Shift+M highlight; Ctrl+Alt+M comment; Ctrl+T table; Ctrl+K link; Ctrl+L clear selected formatting. New image attachments use Obsidian's normal paste/drag behavior. Statistics count the selection or whole source document. Typewriter mode keeps the input line near the editor center.

## Compatibility and limits

Targets the CodeMirror 6 editor in Obsidian 1.5.0+. See [development notes](CONTRIBUTING.md) for the actually tested host. The legacy editor is outside the scope. Mobile input and commands are intended to work but have not been tested on physical devices; macOS/Linux keyboard behavior has not been tested on those systems.

This plugin does not unpack `.effie` archives, decode their private images/tables/links, or implement mind maps, AI, Effie-specific exports or application menus. Native Markdown remains usable without the plugin; comments then appear as literal `++comment++`.

## Changes and license

This iteration adds input conversion, comment rendering, the slash menu and configurable shortcuts. See [CHANGELOG.md](CHANGELOG.md).

Copyright 2026 Henglie. Licensed under [Apache-2.0](LICENSE); third-party licenses are in [NOTICE](NOTICE). This is an independent compatibility plugin.

References: [Effie syntax](https://blog.effie.co/effie-标记语法快速入门/), [Effie Windows tutorial](https://blog.effie.co/effie-tutorial-win/).
