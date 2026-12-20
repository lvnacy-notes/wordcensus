# Word Census: Specification

| Field | Value |
|-------|-------|
| Name | Word Census |
| Manifest `id` | `wordcensus` |
| Author | LVNACY |
| `isDesktopOnly` | `false` |
| `minAppVersion` | `1.13.0` |

## 1. Overview

Word Census is an Obsidian plugin that counts words only inside a defined region of a note. A region is defined by sentinel comments or by a heading. The count is shown in three places: a sidebar panel with a three-mode timer, an inline code-block processor that can sit anywhere in a note, and, on desktop, the status bar.

The changelog in the README only calls out pertinent behavioral shifts from one release to the next.

## 2. Constraints

- Every feature works on mobile. The status bar is desktop only.
- No Node APIs in plugin runtime code.
- `main.ts` holds `onload` and `onunload` and nothing else. Commands, sidebar, processor, status bar and settings tab each live in their own module and are registered from `runtime.ts`. State and persistence live in the pure `store.ts`.
- Every settings edit goes through the store, which runs `normalizeSettings`.
- The settings tab uses the declarative settings API (`getSettingDefinitions`) and has no `display()`.
- Bundler: esbuild. Test runner: Vitest.
- Exported constants, types and interfaces live in `src/types/`, re-exported from its barrel. Test-only ones live in `src/test/test-types.ts`.

## 3. Regions

### 3.1 Sentinel mode

Words are counted between two HTML-comment sentinels:

```markdown
<!-- word count start -->

Words here get counted. Nothing else gets counted.

<!-- word count end -->
```

- A note with several pairs has its counts summed.
- A start with no end counts to the end of the file.
- An end with no start is ignored.
- Nested or duplicate starts are ignored. A duplicate stays in the region and, like every marker, is never counted.
- A pair with nothing between the markers is still a sentinel region. The note counts as zero words and does not fall back to the whole note.
- Markers are matched case-insensitively and tolerate extra whitespace (`<!--word count start-->` works).
- Markers inside fenced code, inline code or frontmatter are ignored.
- A marker inside a comment still marks a region. What the comment covers is a comment wherever the markers fall (4).

### 3.2 Heading mode

Words are counted under a selected heading, until the next heading of the same or a higher level (`##` ends at the next `##` or `#`). Subheadings are included. The heading line itself is not counted.

```markdown
## some other header

## this header is selected for word count

Words here are counted

### this is still under the selected header

So words here are counted as well

## the word count ends above this header
```

**Matching**
- Case-insensitive, with runs of whitespace collapsed.
- When two headings have identical text, the first match wins.
- The region runs from the end of the heading line to the next heading of the same or a higher level, or to the end of the note.
- Subheading titles inside the region count as ordinary text.

**Recognition**
- Only ATX headings (`#` to `######`, up to three spaces of indent) are recognised. Setext headings are not.
- A closing sequence is ignored (`## Title ##` is `Title`). A hash that is part of the title is kept (`## C#`).
- `#tag` is not a heading.
- Headings inside fenced code, HTML or `%%` comments and frontmatter are ignored.

**Region not found.** A configured heading that does not exist yields no count, not zero, and the UI reads "Region not found". It does not fall back to the whole note.

### 3.3 Precedence

1. If the note contains sentinels, use sentinel mode.
2. Otherwise, if a heading is configured, use heading mode.
3. Otherwise, count the whole note.

An inline `wordcount` block with a `heading:` override skips this order and always uses heading mode for that block.

### 3.4 Choosing the heading

Two mechanisms that can coexist:

- **Global setting:** count under the heading named X.
- **Per-note frontmatter:** `word-count-heading: "Chapter 3"`. It takes the place of the global setting for that note.

### 3.5 Module contract (`region.ts`)

`extractRegion(text, { heading })` returns one of:

- `{ mode: 'note' }`
- `{ mode: 'sentinel', pairs }`
- `{ mode: 'heading', heading, found }`

Each carries the region's `text`. Sentinel and heading text always begins with a newline, so a region whose first line is `---` is never taken for frontmatter. `extractSentinelRegions` and `extractHeadingRegion` are also exported. Counting reads `ranges`, not `text` (`countRanges`, `counting/count.ts`).

Each result of `extractRegion` and `extractHeadingRegion` also carries `ranges`, the region's offsets in the note's text as `{ from, to }[]`, with LF line endings. A newline that ends a marker line or heading line is not part of a range. A whole note is one range, and a missing heading has none.

### 3.6 Display options

`DisplayOptions` holds the settings that change how figures are shown and never what is counted: the character and page toggles, which the status bar and sidebar panel share, the two character-count choices, the page unit and the page sizes. `WordCensusSettings` includes it. `buildSummary(count, display)` and `buildStatusContent(count, display)` take it.

### 3.7 Headline

The panel's region summary and the status bar show the same headline: words, then characters if `showCharacters` is on, then pages if `showPages` is on, joined with ` · `. Zero and every number but one take the plural. A missing region reads "Region not found" alone. An inline block shows words only, unless its `display` list asks for more (5.3).

`includeSpacesInCharacterCount` and `includeFormattingInCharacterCount` choose the character figure and its label:

| Spaces | Formatting | Label | `NoteCount` field |
|:--|:--|:--|:--|
| off | off | `812 characters` | `charactersNoSpaces` |
| on | off | `812 characters with spaces` | `characters` |
| off | on | `812 characters with formatting` | `charactersFormattedNoSpaces` |
| on | on | `812 characters with spaces and formatting` | `charactersFormatted` |

Pages are `estimatePages(amount, perPage)` (`counting/pages.ts`), the amount divided by the page size and rounded up. The amount is the words, or with `pageUnit` set to `characters` the character figure above. Pages are worked out for display and are not held in `NoteCount`.

### 3.8 Settings in effect

A `wordcount` block can set settings for its note (5.3). For each setting, the value in effect is the one from the first block in the note that sets it, else the saved one. The status bar, sidebar panel, blocks and sessions all use the values in effect, which `NoteInfo` carries. A block never changes what is saved.

Blocks are found in the note's text outside other fences and frontmatter (`findBlockSettings` and `findBlockHeading`, `block/block-model.ts`). A block setting is read for: the five include choices, the two character-count choices, the page unit and page sizes, `show-status-bar`, `show-characters`, `show-pages`, `reveal-whitespace` and `whitespace-reveal-scope`. The timer settings belong to the vault and cannot be set by a block.

`revealWhitespace` and `whitespaceRevealScope` are saved and can be set by a block. Each editor draws by the values in effect for its note (5.7).

## 4. What counts as a word

**Worked out from the whole note** (`counting/scan.ts`). Frontmatter, fences, inline code, comments and sentinel markers are found once over the whole note, and a region counts what is left inside its ranges. A comment or code span that starts outside the region holds the part that reaches inside.
- Of a comment, a fence and an inline code span, whichever opens first holds the others. A comment marker inside code is code. A backtick or fence inside a comment is part of the comment.
- An unterminated comment runs to the end of the note.
- A backslash before a backtick, `%` or `<` stops it opening anything.
- An inline code span opens and closes on one line.

**Always excluded**
- Frontmatter, only at the very start of the note.
- Sentinel markers.
- Markdown syntax: heading, list, blockquote and callout markers, task checkboxes, table pipes, block ids (`^abc123`), footnote references (`[^1]`), HTML tags.
- Link URLs: Markdown links, wikilinks, reference-style links, autolinks and bare URLs. The display text is counted. For a wikilink, the alias is counted if present, otherwise the target.
- The plugin's own `wordcount` code blocks, even when code blocks are included.

**Toggleable** (`CountOptions`)
- `includeCodeBlocks` (default off): fenced code blocks.
- `includeInlineCode` (default off): inline code spans. Off leaves out the whole span from words and both character forms. On counts the code as written, with its backticks in the formatted form.
- `includeComments` (default off): the text of HTML and `%% ... %%` comments, with their markers in the formatted form.
- `includeFootnotes` (default on): footnote definitions, including indented continuation lines, and inline `^[...]` footnotes. The `[^id]:` marker is never counted.
- `includeEmbeds` (default off): the text of an embed (`![[...]]` target or alias, or `![alt](url)` alt text). The embedded note's contents are not counted.

**Tokenization.** A word is a run of non-whitespace containing at least one letter or number. `well-known` and `don't` are one word each. Chunks in scripts that do not separate words with spaces (Han, Hiragana, Katakana, Thai, Lao, Khmer, Myanmar) are passed to `Intl.Segmenter` with `granularity: "word"`. Hangul is counted by whitespace. Where `Intl.Segmenter` is missing, those scripts count one word per character. The `lib` setting includes `ES2022.Intl`.

**Known limits**
- Indented (four-space) code blocks are not recognised. Only fenced blocks are.
- A `wordcount` block inside a comment still sets the note's heading and settings.
- Math (`$...$`) is counted as ordinary text.

## 5. User interface

### 5.1 Sidebar panel

A custom `ItemView` in the right sidebar. Top to bottom:

1. **Region summary:** the headline (3.7), the mode that matched (sentinel, heading or whole note) and the heading name if there is one.
2. **Mode selector:** one pill with three buttons: Stopwatch, Countdown, Session.
3. **Analog clock face:** an SVG clock that scales to the panel width.
4. **Mode data:** see the table below.
5. **Controls:** start/pause and reset.

The panel updates when the active note changes (debounced on `editor-change`) and refreshes on `active-leaf-change` and file open. Touch targets are at least 44px.

| Mode | Clock face | Data below the clock |
|------|-----------|----------------------|
| Stopwatch | Hands show elapsed time | Elapsed time as a digital readout |
| Countdown | Hands show time remaining, with a shrinking wedge showing progress | Time remaining and the set duration, editable while stopped |
| Session | Hands show elapsed time | Words written since the session started, words per minute, the current region count, and the bound note |

### 5.2 Timer

**Timing**
- Elapsed time is computed from timestamps, never by counting interval ticks.
- The timer takes an injectable time source.
- Timer state lives at plugin level. Switching notes does not reset it.
- A system clock change never makes a run shorter.

**Runs.** Stopwatch, countdown and session each keep their own time. Switching the selected mode never stops or resets anything. Start, pause and reset act on the selected mode only.

**Words per minute.** Uses running time only. It is based on net words (words now minus words at the start) and is never negative. A session that removed more than it wrote shows a negative word count and a rate of zero. The rate is zero before any time has passed.

**Countdown**
- Stops exactly on its duration and flags itself finished. A late check, such as the app returning from the background, still lands on the duration.
- A finished countdown ignores Start until it is reset.
- The store checks on every tick and on return to the foreground, and raises a notice when a countdown newly finishes.
- The duration is editable only while the countdown is not running. Changing it restarts the countdown from the new value.
- The duration is clamped to between 1 second and 24 hours. The default is 25 minutes.

**Session binding**
- A session binds to the note open when it first starts and keeps that note on resume. Words written are measured against that note's region and keep tracking it while the user browses elsewhere.
- If no note is open when a session starts, it still times and shows no word statistics.
- While the bound note's count cannot be read, words written and words per minute show "—". Elapsed time keeps running and the Note row shows the file name from the binding.
- When the note, or a folder holding it, is moved or renamed, the binding follows and the statistics carry on.
- When the note, or a folder holding it, is deleted, the session is paused and unbound and keeps its final figures. The Note row reads "name (deleted)". The words figures are the last count the panel or status bar saw, or "—" if neither had shown that note. The figures stay until the session is reset. Start does nothing until then. A running stopwatch or countdown is not affected. A notice tells the user.

**Persistence.** The setting "Keep timer between sessions" decides whether the timer survives a restart.
- Off: the timer resets when the app restarts, and any saved timer is dropped on the next save.
- On: the timer is saved to plugin data and restored on startup. Every run comes back paused, any stored start time is discarded, and malformed or unknown saved data is replaced with safe defaults. Time the app spent closed is never counted.
- The saved copy has everything running paused, with its time folded in.
- The timer is also saved when the app goes to the background.

**Display.** `m:ss`, or `h:mm:ss` from one hour. Countdowns round up, so `0:00` only appears once finished.

### 5.3 Inline code-block processor

A fenced code block with the language `wordcount` renders the count in place:

````markdown
```wordcount
```
````

- It works anywhere in a note, in Reading view and Live Preview. In Live Preview the rendered result shows while the cursor is outside the block.
- A block without `heading:` counts the note's own region exactly as the sidebar panel does, including the note's `word-count-heading` property.
- The `heading:` line in the block body sets what that block counts:

  ````markdown
  ```wordcount
  heading: Chapter 3
  ```
  ````

  A block with `heading:` counts under that heading in every case, even when the note has sentinels. Matching follows 3.2. If the heading is not found, the block shows "Region not found".
- The body takes a `heading:` line, a `display:` list and setting lines, in any order. Names, and every value but the heading, are case-insensitive. Values are trimmed and may be wrapped in quotes. Where a heading or setting is given twice, the first valid line wins. Unknown names and invalid values are ignored.
- A setting line is the setting's name in kebab case, for example `words-per-page: 300`. Toggles take `true` or `false`, `page-unit` takes `words` or `characters`, `whitespace-reveal-scope` takes `region` or `note`, and page sizes are whole numbers of at least 1.
- The block counts with its own setting lines over the values in effect for the note (3.8).
- Without a `display` list, or with no valid option in it, the block shows the word count and a detail line, for example `Under “Chapter 3”`. If the note cannot be read it shows "Word count unavailable".
- The block refreshes through a `MarkdownRenderChild` when the note is edited (debounced), when its properties change, when settings change and when the active note changes. When the note is open in an editor the block reads the live editor text. Otherwise it reads the cached file.

**The `display` list**

`display:` stands alone on its line, followed by lines beginning with `-`. Blank lines are skipped and the list ends at the first other line. Each option shows once, on its own line, in the order listed, whatever the display toggles say.

| Option | Line |
|:--|:--|
| `word-count` | `34 words`, with the region beside it |
| `char-count` | `5400 characters`, never with spaces |
| `char-count-with-spaces` | `5400 characters with spaces` |
| `page-count` | `11 pages` |
| `session-time` | `24:10 session time` |
| `session-words` | `312 words this session` |
| `session-wpm` | `13 words per minute` |
| `session-characters` | `1520 characters this session`, labelled as in 3.7 |

- Both character options follow `includeFormattingInCharacterCount`.
- A missing region puts one "Region not found" line in place of the word, character and page figures.

Only the word count is in bold: the `word-count` line, or the single line of a block without a `display` list. Every other line is in regular weight.

**Session figures**

- They show the running session, whichever note it is bound to. With none active, one "No active session" line stands for them all. A session ended by the deletion of its note is not active.
- They count the bound note's own region, never the block's `heading:`, with the values in effect for that note and the block's setting lines on top.
- A paused session adds `(paused)` to the time line, or to the first session line when the time is not listed.
- A figure that cannot be measured shows `—`. A session with no note shows its time.
- When the bound note is not the block's note, `Session note: <title>` follows the last session line. It activates the tab showing that note, loaded or not, or opens a new tab (`obsidian/open-note.ts`).
- Only a block listing a session option follows the timer. A tick redraws the block without reading the note again.

### 5.4 Status bar (desktop only)

An item showing the headline (3.7), such as `142 words · 812 characters (region)`, with a tooltip showing the mode and the matched region. The `(region)` suffix appears when the count covers only part of the note. It is not created on mobile. It is hidden when `showStatusBar` in effect for the active note is off.

### 5.5 Commands

- "Open word count panel": reveals the sidebar view.
- "Add word count region start" and "Add word count region end": insert the sentinel at the cursor, replacing any selection.
- "Toggle whitespace reveal": flips `revealWhitespace` through `store.updateSettings`. A note whose block sets `reveal-whitespace` shows no change.

### 5.6 Settings

| Setting | Default | Notes |
|:--------|:--------|:------|
| Heading | blank | Used for notes with no sentinels. Blank counts the whole note. Trimmed on save. Edits are debounced by 500 ms |
| Include code blocks | off | Fenced code only |
| Include inline code | off | Code between backticks |
| Include comments | off | HTML and `%%` comments, not sentinel markers |
| Include footnotes | on | Definitions and inline footnotes |
| Include embeds | off | The name or alt text of an embed |
| Default countdown | 25 | Whole minutes, 1 to 1440. The length of a new countdown. It can also be changed in the panel while a countdown is stopped |
| Keep timer across restarts | off | Saves the timer and restores it paused |
| Show status bar item | on | Desktop only |
| Show character count | off | Status bar and sidebar panel |
| Include spaces in character count | off | Row shown when `showCharacters` is on or `pageUnit` is `characters` |
| Include formatting in character count | off | Row shown when `showCharacters` is on or `pageUnit` is `characters` |
| Show page count | off | Status bar and sidebar panel |
| Page unit | words | `words` or `characters` |
| Words per page | 250 | Whole number, at least 1. Row shown when the unit is `words` |
| Characters per page | 1500 | Whole number, at least 1. Row shown when the unit is `characters` |
| Reveal whitespace | off | Display group |
| Whitespace reveal scope | region | `region` or `note`. Row shown when `revealWhitespace` is on |

**Saved data.** Settings are top-level fields in `data.json`. A `timer` field is present only when "keep timer" is on. Everything read back is untrusted: a field of the wrong type falls back to its default, the countdown length is rounded and clamped, unknown fields are dropped, and the plugin always loads.

**The tab** (`SettingsTab.ts`) describes its controls with `getSettingDefinitions`. The counting settings sit unheaded at the top. Timer and Display are groups. The tab overrides `getControlValue` and `setControlValue` to read from and write to the store. Pending debounced edits are applied when the tab closes. A row that depends on another setting has a `visible` function, and the tab calls `refreshDomState()` on every change.

### 5.7 Whitespace reveal

One CodeMirror extension, built by `buildEditorExtension` (`obsidian/editor-extension.ts`) and registered once with `registerEditorExtension` from `runtime.ts`. It is never reconfigured. `WhitespaceHighlighter` is the plugin value, one per editor. It draws by the values in effect for the editor's note and does not read the settings itself: its dependencies are the editor's note path (from `editorInfoField`), the note's `word-count-heading` property, the saved settings and the metadata cache's `changed` event.

- **What is drawn.** Each whitespace character, as `\p{White_Space}` defines it, gets a glyph: `→` for a tab, `¶` for a line break, `·` for every other. A zero-width space and a byte order mark are not whitespace and get none. Spaces and tabs are marks that carry the glyph in a `data-wordcensus-glyph` attribute, and `styles.css` draws it with `::before`. A line break is a zero-width widget (`LineBreakWidget`) with the same attribute.
- **Neighbouring marks.** CodeMirror joins neighbouring marks that are equal, so a run of spaces would show one glyph. A run takes two marks in turn, counted from the start of the run, so an edit elsewhere leaves a run's marks as they are.
- **Ranges.** `revealRanges` (`whitespace/whitespace-model.ts`) works out the ranges to draw in from the note text, the saved settings and the heading property: none when reveal is off or the region is missing, one range for the whole note, or the region's ranges. It takes the settings in effect from `findBlockSettings`, and the heading from `findBlockHeading` before the property, as the counters do. It is worked out again only when the document, the note path, the property or the settings object changes.
- **Visible part only.** The plugin value searches the editor's visible ranges, each taken to the line break past its end, and nothing else.
- **Redraw.** `runtime.ts` calls `workspace.updateOptions()` on every settings change, which makes open editors update. A change to a note's heading property redraws that note's editors. The redraw after a settings change, including in a table cell, is confirmed in Obsidian.
- **Table cells.** In Live Preview the editor of a table cell holds only the cell's text. It finds its host editor from the DOM (`EditorView.findFromDOM`), reads the note and its text from the host, and takes the table's place in the note from the host's `posAtDOM`. The whole cell is drawn if the table's start is inside the region, and no `¶` is drawn. A cell editor is built before it is placed, so it looks for its host once more in a zero-delay timer, which `destroy` clears. In source mode a table is ordinary text.

### 5.8 Selection count

The active editor's selection is counted against the region's count and shown as `12 of 142 words`, and as `85 of 812 characters` where characters are shown. There is no setting.

- **State.** `createSelectionState` (`selection/selection-state.ts`) holds the selection of the active editor, a `NoteSelection`: the note's path, the non-empty selected ranges and, in a table cell, the cell. `publish` calls the subscribers only when the selection differs from the last. The panel's and the status bar's `watchNotes` also subscribe to it, and every block does through `subscribeSelection`. A block reads again only when the selection is in its note or it showed one before.
- **Publishing.** `startSelectionTracking` (`obsidian/selection-source.ts`) registers a CodeMirror `updateListener` that reacts to `selectionSet`, `docChanged` and `focusChanged` in the editor that has focus, and publishes after 150 ms. The selection is also read again from the most recent tab of the main window on `active-leaf-change`, `file-open` and `layout-change`, the last for a change of view mode, since an editor that is not focused reports nothing. Reading view and a tab that is not a Markdown note publish no selection. Moving focus to a sidebar leaves the selection as it is.
- **Counting.** `countSelection` (`selection/selection-model.ts`) clips each selected range to the region's ranges (`regionRanges`, or `headingRanges` for a block with `heading:`) and counts the pieces with `countRanges`, the call the region count uses, so exclusions come from the whole note. The selections of a multiple selection are added. A published selection holds only offsets; the note is read again for its text.
- **Table cells.** The editor of a cell holds only the cell's text, so the selection carries the cell's text and the table's place in the note from the host editor's `posAtDOM` (`editor/find-host-editor.ts`). The whole cell is in the region or out of it by where the table sits.
- **Surfaces.** `describeNote` and `countBlock` take the selection and set `selection` on `NoteInfo` and `BlockCount`, only when the selection's path is the note's. `formatAmount` and `formatCharacters` write `x of y`, and `buildSummary`, `buildStatusContent` and the block lines pass the selection through.

## 6. Code structure

`main.ts` and `styles.css` are at the project root. Everything else is under `src/`. Tests sit next to the code they test.

```
main.ts                  onload and onunload only
styles.css               panel, clock and inline-block styling
manifest.json
versions.json
version-bump.js
esbuild.config.js
eslint.config.js
vitest.config.js
tsconfig.json
src/
  guards.ts              type guards shared across modules (isRecord)
  paths.ts               pure: vault path helpers
  runtime.ts             builds the store and driver, registers every feature with Obsidian
  block/
    block-controller.ts  keeps one wordcount block current; owns its note and timer subscriptions
    block-lines.ts       pure: count + display list + session -> the block's lines
    block-model.ts       pure: parses a block's source, finds what a note's blocks set, counts for a block
    block-view.ts        renders a block's lines as DOM and reports link clicks
  commands/
    add-region-end.ts    the "Add word count region end" command
    add-region-start.ts  the "Add word count region start" command
    open-panel.ts        the "Open word count panel" command
    toggle-whitespace.ts the "Toggle whitespace reveal" command
  counting/
    characters.ts        pure: region text -> the four character figures
    choices.ts           pure: a note's region counted with every include choice
    count.ts             pure: region text + options -> words and characters
    note-count.ts        pure: note text + settings (+ per-note heading) -> NoteCount
    pages.ts             pure: amount + page size -> pages
    region.ts            pure: text + config -> region text and ranges
    scan.ts              pure: a whole note's comments, code and markers, and a range written without what is not counted
    segments.ts          pure: splits text into prose, code and wordcount fences; placeholders
    summary.ts           pure: note count -> headline, detail line and labelled figures
  editor/
    find-host-editor.ts  finds the editor that holds a table cell's editor
  obsidian/              the Obsidian-facing layer
    activateView.ts      reveals the sidebar view
    editor-extension.ts  builds the CodeMirror extension from the app and the store
    note-source.ts       reads notes from the vault
    open-note.ts         activates the tab showing a note, or opens one
    processor.ts         builds the wordcount code-block callback
    selection-source.ts  publishes the active editor's selection to the selection state
    SettingsTab.ts       the settings tab
    status-bar.ts        adds the status bar item and builds its controller
    View.ts              the sidebar ItemView, a shell around the panel controller
    watcher-sources.ts   the Obsidian events behind the shared note watcher
    WordCountBlock.ts    the MarkdownRenderChild for one block, a shell around the block controller
  panel/
    clock-face.ts        hand angles and wedge path (pure), SVG clock face
    panel.ts             renders a PanelModel as DOM and reports user actions
    panel-controller.ts  keeps the open panel current; owns its subscriptions
    panel-model.ts       pure: timer + notes -> everything the panel shows
  selection/
    selection-model.ts   pure: clips selections to region ranges and counts them
    selection-state.ts   pure: holds the active editor's selection and notifies subscribers
  settings/
    settings.ts          pure: defaults, normalizeSettings, timer load and save
    store.ts             pure: settings and timer, load, save, updateSettings, subscribe
  status-bar/
    status-bar-controller.ts  keeps the item current; owns its subscriptions
    status-bar-model.ts       pure: count -> item text and tooltip
  types/                 every exported constant, type and interface
    index.ts             barrel: the path other modules import from
    block.ts             the wordcount code block
    counting.ts          counting and regions
    markdown-patterns.ts Markdown patterns shared by the counters, region.ts and block-model.ts
    panel.ts             the sidebar panel
    runtime.ts           the running plugin
    selection.ts         the selection count
    settings.ts          settings and saved data
    status-bar.ts        the status bar item
    timer.ts             the timer and sessions
    watcher.ts           the note watcher
    whitespace.ts        whitespace reveal
  timer/
    last-counts.ts       pure: remembers the session note's last count
    session-tracker.ts   keeps the session note's latest counts while a session is active
    timer.ts             pure: timer state machine with injectable clock
    timer-driver.ts      ticks the timer in real time (injected scheduler, clock, foreground and background hooks, notices)
  watcher/
    note-watcher.ts      pure: one shared watcher over injected sources
  whitespace/
    LineBreakWidget.ts   the widget drawn at a line break
    WhitespaceHighlighter.ts  CodeMirror plugin value: draws the glyphs in one editor
    whitespace-model.ts  pure: glyphs, drawn ranges and visible stretches
  test/
    block-settings.test.ts  integration: block settings across reading, baselines, panel and block
    fakes.ts             shared builders and fakes
    region-count.test.ts integration: region extraction feeding the counter
    test-types.ts        types used only by tests
docs/
  Code Style Guide.md
  LVNACY Testing Philosophy.md
  SPEC.md
  TESTING.md
  graphics/
.coverage/
  baseline.json
  check-coverage-ratchet.js
```

Each module has a `.test.ts` beside it.

### 6.1 Shared note watcher

The panel, the status bar and every `wordcount` block watch notes through one `NoteWatcher` (`watcher/note-watcher.ts`).

- It listens to Obsidian only while something is subscribed.
- It merges edits into one debounced notification (500 ms).
- It reports setting changes, so a counting setting refreshes the panel, status bar and blocks.
- A subscriber says which notes' property changes it wants: the active note, listed paths, or all.
- Move and delete handlers run before subscribers are notified.
- Events arrive through `WatcherSources`, which `obsidian/watcher-sources.ts` supplies.

### 6.2 Pure modules

`count.ts`, `region.ts`, `scan.ts`, `summary.ts`, `timer.ts`, `store.ts`, `panel-model.ts`, `note-count.ts`, `block-model.ts`, `block-lines.ts`, `status-bar-model.ts`, `selection-model.ts`, `selection-state.ts` and `note-watcher.ts` import nothing from Obsidian.

### 6.3 Module layout

Rules are in `Code Style Guide.md`.

- A module with numerous declarations reads top to bottom in banner-headed sections: Interfaces and Types, Declared Variables and Constants, Functions. A small module omits the banners and alphabetizes its functions. Declarations are alphabetical, except where one must follow another it depends on.
- A class file is named for the class in PascalCase, puts the class first, then supporting functions, with methods alphabetized. Every other file is kebab-case.
- A command file puts `buildInvokeCommand` first.
- Test files are not laid out this way.
- Shared helpers have one definition each: the frontmatter, fence, inline code and sentinel patterns in `types/markdown-patterns.ts`, `isRecord` in `guards.ts`, `buildSummary` in `counting/summary.ts`, `MINUTE_MS` in `types/timer.ts`.
- Source is grouped by purpose under `src/`: `counting/`, `editor/`, `obsidian/`, `panel/`, `selection/`, `settings/`, `timer/`, `watcher/`, `commands/`.

## 7. Tooling

| File | Contents |
|------|----------|
| `package.json` | pnpm, Node >= 24. Scripts: `dev`, `typecheck`, `typecheck:fast`, `lint`, `test*`, `build`, `version`, and a `test:ratchet` that chains coverage and the Ratchet check |
| `esbuild.config.js` | `dist/` output, ES2020 target, `main.ts` and `styles.css` entry points, `EMULATE_MOBILE` define |
| `eslint.config.js` | Shared and type-aware rule blocks and a Node-tooling override block. `obsidianmd/ui/sentence-case` has `Word Census` as a brand |
| `vitest.config.js` | `obsidian-test-mocks` alias, jsdom, `src/**/*.test.ts` include, coverage config. Documented in `TESTING.md`, "Vitest configuration" |
| `tsconfig.json` | `moduleResolution: bundler`, `isolatedModules`, `ES2022.Intl` in `lib` |
| `.coverage/check-coverage-ratchet.js` | The Ratchet. The baseline moves by hand |
| `version-bump.js` | Bumps `manifest.json` and `versions.json` |

Testing follows `LVNACY Testing Philosophy.md`. Project specifics are in `TESTING.md`: load-bearing behaviors, trust boundaries and known gaps. The timer is built on an injectable clock and fake timers.