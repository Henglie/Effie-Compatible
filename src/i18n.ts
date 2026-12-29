import * as Obsidian from 'obsidian';

const zh = {
  settings: 'Effie 兼容', language: '界面语言', automatic: '跟随 Obsidian',
  writing: '写作外观', visibleSyntax: '保留 Markdown 符号的样式编辑',
  visibleSyntaxDesc: '默认关闭。开启后保留 **、_、~~、==、++ 等行内符号及效果，分隔线和列表正常渲染，任务框可点击勾选。光标移动不收起行内符号。关闭恢复此前的编辑模式；阅读视图不受影响。',
  completeTask: '标记任务完成', incompleteTask: '取消任务完成',
  toggleVisibleSyntax: '切换保留符号的样式编辑', visibleSyntaxOn: '保留符号的样式编辑：开启', visibleSyntaxOff: '保留符号的样式编辑：关闭',
  colorTheme: '文稿配色', hostColors: '跟随宿主主题', effieAuto: 'Effie 明暗跟随宿主',
  colorThemeDesc: '仅改变文稿编辑区与阅读区，不更换 Obsidian 全局主题。Effie 配色为粗体、斜体、删除线、标注、评论等附加专用颜色；与保留符号、打字机开关独立。原版的浅色符号和删除线对比较低，重视可读性时选宿主主题。',
  typewriterDesc: '输入与移动光标时，将当前行保持在编辑区中部；上下留白按当前窗格高度计算。可与保留符号和任意配色组合。',
  conversion: '输入转换', conversionDesc: '仅转换正在输入的内容；打开笔记不会改写原文。代码、链接、公式和属性区保持原样。',
  highlights: '标注转高亮', highlightsDesc: '输入完整的 ::文字:: 后转为 ==文字==。',
  annotations: '注释转提示框', annotationsDesc: '行首输入 %% 和空格后转为可见的 note 提示框。关闭后使用 Obsidian 原生隐藏注释。',
  codeBlocks: 'Effie 代码块', codeBlocksDesc: '行首输入两个反引号和空格，生成标准围栏代码块。',
  convertPaste: '转换粘贴内容', convertPasteDesc: '粘贴时同样识别 Effie 语法；默认关闭，避免误解原生 %% 注释。',
  comments: '渲染 Effie 评论', commentsDesc: '保留 ++评论++ 原文，在实时预览和阅读视图中显示评论样式；普通实时预览仅编辑评论时显示符号，保留符号模式始终显示。',
  slash: '斜杠标记面板', slashDesc: '行首或空白后输入 / 调出格式菜单；Esc 关闭，普通路径和网址不触发。',
  shortcuts: 'Effie 快捷键预设', shortcutsDesc: '默认启用。仅在 Markdown 编辑区优先使用勾选的 Effie 键位；关闭某项或整个预设即可交还原快捷键。所有命令也可在 Obsidian「快捷键」中自行绑定。',
  shortcutItems: '启用的键位', enableAll: '全部启用', disableAll: '全部关闭',
  noteTitle: '注释', help: '语法与快捷键说明', convertSelection: '转换选中的 Effie 语法', selectFirst: '请先选中需要转换的文字。',
  bold: '粗体', italic: '斜体', highlight: '标注', strike: '删除线', comment: '评论', redo: '重做',
  inlineCode: '行内代码', codeBlock: '代码块', annotation: '注释块', quote: '引用',
  bullet: '无序列表', ordered: '有序列表', heading1: '一级标题', heading2: '二级标题',
  heading3: '三级标题', heading4: '四级标题', heading5: '五级标题', heading6: '六级标题',
  table: '插入表格', link: '插入链接', image: '插入库内图片', footnote: '插入脚注', clearFormatting: '清除选中内容的格式',
  timestamp: '插入时间戳', rule: '分隔线', fold: '折叠／展开当前项',
  leftSidebar: '显示／隐藏左边栏', rightSidebar: '显示／隐藏右边栏',
  statistics: '字数统计', typewriter: '打字机模式',
  statisticsTitle: '文稿统计', selected: '选中内容', document: '整篇文稿', chars: '字符（不含空白）',
  words: '词数／中日韩文字数', paragraphs: '非空行', close: '关闭',
  helpText: '::标注:: → ==标注==\n行首 %% 和空格 → note 提示框\n行首两个反引号和空格 → 围栏代码块\n++评论++ → 保留源码并自渲染\n\n支持 / 标记面板和可选的 Effie 编辑快捷键。通用复制、撤销、查找等沿用 Obsidian。\n\n写作外观：可开启「保留 Markdown 符号的样式编辑」，让符号与样式同时可见；配色和打字机模式独立开关。分隔线和列表正常显示，任务框可点击并同步回 Markdown；图片、表格等仍显示源码。\n\n旧文稿：选中文字，运行「转换选中的 Effie 语法」。此操作可撤销。不会解包 .effie 文件或解码私有图片、表格。',
  noChanges: '选中内容没有可转换的 Effie 语法。', converted: '已转换选中内容，可撤销。',
  typewriterOn: '打字机模式：开启', typewriterOff: '打字机模式：关闭',
  placeholder: '文字', linkLabel: '链接文字', imageLabel: '图片说明', header: '标题',
  shortcutScope: 'Mac 上 Ctrl 对应 Cmd。预设只在编辑区生效；启用项会优先于同键位的宿主命令。',
  unavailable: '当前没有可折叠的内容。'
};
export type MessageKey = keyof typeof zh;
const en: Record<MessageKey, string> = {
  settings: 'Effie Compatible', language: 'Interface language', automatic: 'Follow Obsidian',
  writing: 'Writing appearance', visibleSyntax: 'Styled editing with visible Markdown',
  visibleSyntaxDesc: 'Off by default. Keeps **, _, ~~, == and ++ visible with their effects, while rendering horizontal rules, list bullets and clickable task checkboxes. Moving the cursor does not hide inline markers. Turning it off restores the previous editor mode; Reading view is unchanged.',
  completeTask: 'Mark task complete', incompleteTask: 'Mark task incomplete',
  toggleVisibleSyntax: 'Toggle styled editing with visible Markdown', visibleSyntaxOn: 'Visible Markdown styling: on', visibleSyntaxOff: 'Visible Markdown styling: off',
  colorTheme: 'Document palette', hostColors: 'Use host theme', effieAuto: 'Effie light/dark follows host',
  colorThemeDesc: 'Only colors document editors and readers, not the global Obsidian theme. Effie palettes add dedicated colors to bold, italic, strikethrough, highlights and comments. Independent of visible Markdown and typewriter mode. Original pale markers and strikethrough have low contrast; use the host theme for higher readability.',
  typewriterDesc: 'Keeps the current line near the center while typing or moving the cursor. Padding follows the editor pane height. Works with visible Markdown and any palette.',
  conversion: 'Input conversion', conversionDesc: 'Only converts text being entered. Opening a note does not rewrite it. Code, links, math and frontmatter are preserved.',
  highlights: 'Convert highlights', highlightsDesc: 'Convert a completed ::text:: span to ==text==.',
  annotations: 'Convert annotations', annotationsDesc: 'Type %% followed by a space at the start of a line to insert a visible note callout. Disable to use native hidden comments.',
  codeBlocks: 'Effie code blocks', codeBlocksDesc: 'Type two backticks and a space at the start of a line to insert a fenced code block.',
  convertPaste: 'Convert pasted text', convertPasteDesc: 'Also interpret pasted text as Effie syntax. Off by default to preserve native %% comments.',
  comments: 'Render Effie comments', commentsDesc: 'Keep ++comment++ in the source and style it in Live Preview and Reading view. Normal Live Preview reveals markers while editing; visible Markdown mode always shows them.',
  slash: 'Slash formatting menu', slashDesc: 'Type / at the start of a line or after whitespace. Escape dismisses it; ordinary paths and URLs do not trigger it.',
  shortcuts: 'Effie shortcut preset', shortcutsDesc: 'On by default. Enabled shortcuts take priority only in the Markdown editor. Disable an item or the preset to restore the previous behavior. Commands can also be assigned in Obsidian Hotkeys.',
  shortcutItems: 'Enabled bindings', enableAll: 'Enable all', disableAll: 'Disable all',
  noteTitle: 'Note', help: 'Syntax and shortcut guide', convertSelection: 'Convert selected Effie syntax', selectFirst: 'Select the text to convert first.',
  bold: 'Bold', italic: 'Italic', highlight: 'Highlight', strike: 'Strikethrough', comment: 'Comment', redo: 'Redo',
  inlineCode: 'Inline code', codeBlock: 'Code block', annotation: 'Annotation', quote: 'Blockquote',
  bullet: 'Bullet list', ordered: 'Numbered list', heading1: 'Heading 1', heading2: 'Heading 2',
  heading3: 'Heading 3', heading4: 'Heading 4', heading5: 'Heading 5', heading6: 'Heading 6',
  table: 'Insert table', link: 'Insert link', image: 'Insert vault image', footnote: 'Insert footnote', clearFormatting: 'Clear selection formatting',
  timestamp: 'Insert timestamp', rule: 'Horizontal rule', fold: 'Fold / unfold current item',
  leftSidebar: 'Toggle left sidebar', rightSidebar: 'Toggle right sidebar',
  statistics: 'Word count', typewriter: 'Typewriter mode',
  statisticsTitle: 'Document statistics', selected: 'Selection', document: 'Entire document', chars: 'Characters (excluding whitespace)',
  words: 'Words / CJK characters', paragraphs: 'Non-empty lines', close: 'Close',
  helpText: '::highlight:: → ==highlight==\nLine-start %% and space → note callout\nLine-start two backticks and space → fenced code\n++comment++ → source preserved, custom styling\n\nUse the / menu and optional Effie editor shortcuts. Standard copy, undo and find remain provided by Obsidian.\n\nWriting appearance: enable styled editing with visible Markdown to keep tokens and effects together. Palette and typewriter mode are independent. Horizontal rules, lists and clickable task checkboxes are rendered; task changes update Markdown. Images and tables still show source.\n\nExisting text: select it and run “Convert selected Effie syntax”. The change is undoable. This plugin does not unpack .effie archives or decode private images and tables.',
  noChanges: 'No convertible Effie syntax in the selection.', converted: 'Selection converted. You can undo this change.',
  typewriterOn: 'Typewriter mode: on', typewriterOff: 'Typewriter mode: off',
  placeholder: 'text', linkLabel: 'link text', imageLabel: 'image description', header: 'Heading',
  shortcutScope: 'Ctrl maps to Cmd on macOS. Preset bindings apply only in the editor and take priority over host commands with the same keys.',
  unavailable: 'Nothing to fold at the current position.'
};
export type Language = 'auto' | 'zh' | 'en';
export function translator(language: Language): (key: MessageKey) => string {
  const currentLanguage = (Obsidian as typeof Obsidian & { getLanguage?: () => string }).getLanguage;
  const locale = language === 'auto' ? (currentLanguage?.() ?? window.localStorage.getItem('language') ?? Obsidian.moment.locale()) : language;
  const messages = locale.startsWith('en') ? en : zh;
  return key => messages[key] ?? zh[key];
}
