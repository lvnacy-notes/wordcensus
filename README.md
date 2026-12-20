<div align="center">
<br />
<img
    src="./docs/graphics/word-census-emblem.png"
    width="128px"
    alt="Word Census emblem"
/>
<br />
<br />

# Word Census

An [Obsidian](https://obsidian.md) plugin that counts words only inside a region of a note, not the whole thing. Mark the region with a pair of comments or point the plugin at a heading, and Word Census counts what's there: in a sidebar panel with a stopwatch, a countdown and a writing-session timer, in an inline `wordcount` block you can place anywhere, and in the status bar on desktop.

It's built for people who keep notes, outlines and drafts in the same file and want to know how long the draft itself is. It works on mobile as well as desktop.

[![CI](https://github.com/lvnacy-notes/wordcensus/actions/workflows/ci.yaml/badge.svg)](https://github.com/lvnacy-notes/wordcensus/actions/workflows/ci.yaml) [![Release](https://github.com/lvnacy-notes/wordcensus/actions/workflows/release.yaml/badge.svg)](https://github.com/lvnacy-notes/wordcensus/actions/workflows/release.yaml)

</div>


## Features

### Count a region, not a whole note

- **Between markers.** Wrap the part you want counted in `<!-- word count start -->` and `<!-- word count end -->`. The **Add word count region start** and **Add word count region end** commands insert them at the cursor. A note can hold several pairs, and their counts are added together.
- **Under a heading.** Name a heading and Word Census counts everything beneath it, subheadings included, until the next heading of the same or a higher level. Set one heading globally in the settings, or override it for a single note with a `word-count-heading` property or a `heading:` line in a `wordcount` block in that note. A block's heading wins over the property, which wins over the setting, and the status bar and sidebar follow it.
- **Whole note.** With neither in place, the whole note is counted.

Markers take precedence over a heading. A heading that can't be found shows "Region not found" instead of quietly counting the whole note.

### What counts as a word

Frontmatter, Markdown syntax and link URLs are never counted. Link text is. Five things are up to you:

- **Include code blocks** (off by default): words inside fenced code blocks.
- **Include inline code** (off by default): the code between backticks in a line.
- **Include comments** (off by default): the text of `<!-- -->` and `%% %%` comments. Start and end markers are never counted.
- **Include footnotes** (on by default): the text of footnote definitions.
- **Include embeds** (off by default): the text of embed links.

Comments are worked out from the whole note, so a comment that starts before your region still hides the part of it that reaches inside. A `<!--` or `%%` inside inline code or a code block is code, not the start of a comment. [Settings](#settings) shows what each option changes.

Hyphenated words and contractions count as one word. Chinese, Japanese, Thai and other scripts written without spaces are segmented properly where the device supports it.

### Characters and pages

The status bar and sidebar panel can show characters and an estimated page count after the word count, for example `142 words · 812 characters · 1 page`. Both are off by default and each has its own setting, which covers both places. A `wordcount` block shows them when you [list them](#choose-what-a-block-shows).

**What counts as a character.** Frontmatter, link URLs, link reference definitions, `wordcount` blocks and whatever the counting settings exclude (code blocks, inline code, comments, footnotes, embeds) are never counted. Markdown syntax and HTML tags are left out unless **Include formatting in character count** is on (`include-formatting` in a block). Spaces are left out unless **Include spaces in character count** is on (`include-spaces` in a block), and then any run of whitespace counts as one space, with leading and trailing whitespace dropped. Text inside code is counted as written. An emoji is one character. The two settings do nothing unless characters are shown, or a page is measured in characters.

With formatting on, a link's URL still isn't counted: `[here](url)` counts as `[here]()` and `[[target|alias]]` as `[[|alias]]`.

**Pages are an estimate.** A page is 250 words by default, the mass market standard: US Letter, 12-point type, 1-inch margins, double-spaced. The count is rounded up. To change what a page is, set **Page unit**:

- **Words:** set **Words per page**.
- **Characters:** set **Characters per page** (1500 to start). The two character settings above decide whether spaces and formatting are counted, whether or not characters are shown.

Each unit keeps its own number when you switch between them.

### Whitespace reveal

Turn on **Reveal whitespace** to see the whitespace in the editor: `·` for every space, `→` for a tab and `¶` at the end of each line. Every kind of space is drawn as `·`, including the non-breaking and narrow non-breaking space, so a stray one is easy to find. It is off by default and works in source mode and Live Preview. It does not apply in Reading view.

**Whitespace reveal scope** chooses where it is drawn:

- **Counted region:** only inside the region being counted, found as in [Order of precedence](#order-of-precedence). Text inside it that is left out of the count, such as a comment, is drawn too. A note with no markers and no heading is drawn in full, and a heading that can't be found draws nothing.
- **Whole note:** everything.

The **Toggle whitespace reveal** command turns the setting on and off. A `wordcount` block can set `reveal-whitespace` and `whitespace-reveal-scope` for its own note, and then the command has no visible effect on that note, because the block's lines win over the saved setting. In a Live Preview table, the cell you are editing follows where its table sits: it is drawn when the table is inside the region, and it has no `¶`.

### Selection count

Select text in the editor and the word count reads against the region's: `12 of 142 words`. The status bar and sidebar panel show it for the active note, with characters (`85 of 812 characters`) when characters are shown. A `wordcount` block shows it only for the note you are editing, on its word line and on its `char-count` and `char-count-with-spaces` lines. Pages always show the region. There is no setting.

- If a selection starts or ends outside the counted region, only the part inside the region is counted. A selection entirely outside it shows the region count.
- Text that is left out of the region count is left out of a selection count too, wherever the selection starts or ends, so selecting everything gives the region count.
- Several selections are added together. A cursor with nothing selected is no selection, and Reading view shows the region count.
- A selection in a Live Preview table cell is counted when its table is inside the region, from the cell's own text.

### Sidebar panel and timers

Open it with the **Open word count panel** command. It shows the region's count and which mode matched, an analog clock, and three timers that run independently of one another:

- **Stopwatch** for elapsed time.
- **Countdown** that stops at zero and tells you it's finished. The default length is configurable.
- **Session** that binds to the note you start it in and tracks words written and words per minute, counting only the time it was running. It follows the note if you rename or move it. If the note is deleted, the session ends and keeps its final figures until you reset it.

  A session counts its note with the settings and region in effect, so its figures can jump when the region changes mid-session, for example when you add a `wordcount` block with a `heading:` line. Changing which text is included (code blocks, inline code, comments, footnotes, embeds) changes "Region words" but not "Words written": that figure only counts what has been written since the session started. While the region can't be found, the session's figures show `—` and counts resume when it is found again.

Elapsed time comes from timestamps, so timers stay accurate when a mobile app is in the background. Timers can optionally be kept across restarts; a timer that was running comes back paused.

### Inline `wordcount` block

Put this anywhere in a note to show its live count in place:

````markdown
```wordcount
```
````

To count under a particular heading instead, add a `heading:` line:

````markdown
```wordcount
heading: Chapter 3
```
````

The block never counts itself.

#### Choose what a block shows

A block shows the word count unless you give it a `display` list. Each figure gets its own line, in the order you list them, whatever the character and page settings say.

````markdown
```wordcount
heading: Chapter 3
display:
  - word-count
  - char-count
  - page-count
  - session-time
```
````

| Option | Shows |
|--------|-------|
| `word-count` | Words, with the region counted |
| `char-count` | Characters without spaces |
| `char-count-with-spaces` | Characters with spaces |
| `page-count` | Estimated pages |
| `session-time` | How long the writing session has run |
| `session-words` | Words written in the session |
| `session-wpm` | Words per minute |
| `session-characters` | Characters written in the session, counted as your character settings say |

Write each option on its own line starting with `-`. Unknown options are ignored.

Session figures follow the session running in the sidebar panel, whichever note it was started on. If that is another note, the block links to it. The link switches to the note's tab, or opens one. With no session running, the block says so.

#### Settings for one note

A block can set how its note is counted and shown, with one line per setting:

````markdown
```wordcount
include-code-blocks: true
page-unit: characters
characters-per-page: 1800
```
````

| Line | Values |
|------|--------|
| `include-code-blocks`, `include-inline-code`, `include-comments`, `include-footnotes`, `include-embeds` | `true` or `false` |
| `include-spaces`, `include-formatting` | `true` or `false`. They do nothing unless characters are shown or a page is measured in characters |
| `show-status-bar`, `show-characters`, `show-pages` | `true` or `false` |
| `page-unit` | `words` or `characters` |
| `words-per-page`, `characters-per-page` | A whole number, at least 1 |
| `reveal-whitespace` | `true` or `false` |
| `whitespace-reveal-scope` | `region` or `note` |

These apply to the note everywhere it is counted: the status bar, the sidebar panel, sessions and blocks. When several blocks in a note set the same thing, the first one wins there, while each block still uses its own lines for its own figures. That includes its session figures. A block's settings never change the ones saved in the plugin's settings.

### Status bar

On desktop, the status bar shows the active note's count, with characters and pages if they are switched on. It can be turned off in the settings, or for one note with a `show-status-bar` line.

## Settings

Each row is a setting, and each column a figure it can change. A dash means no change. **Characters** is the text that is counted, **Formatting** is what counting with formatting adds to it, and **Spaces** is whether the spaces in it count.

| Setting | Default | Words | Characters | Formatting | Spaces | Pages | What else it does |
|---------|---------|-------|------------|------------|--------|-------|------------------|
| Heading | blank | Counts under this heading when a note has no markers | Same region | Same region | Same region | Same region | Blank counts the whole note |
| Include code blocks | off | Adds words in fenced code | Adds the code | Adds the fence lines | As chosen for the rest | Follows the page unit | |
| Include inline code | off | Adds words in inline code | Adds the code | Adds the backticks | As chosen for the rest | Follows the page unit | |
| Include comments | off | Adds words in comments | Adds the comment text | Adds `<!-- -->` and `%% %%` | As chosen for the rest | Follows the page unit | Start and end markers are never counted |
| Include footnotes | on | Adds footnote text | Adds footnote text | Adds `[^1]` and `^[ ]` | As chosen for the rest | Follows the page unit | |
| Include embeds | off | Adds the name or alt text of an embed | Adds the same | Adds the brackets | As chosen for the rest | Follows the page unit | The embedded note itself is not counted |
| Include spaces in character count | off | — | Counts each run of whitespace as one space | Applies to it too | Turns them on | Only when a page is measured in characters | Shown when characters are shown or measure a page |
| Include formatting in character count | off | — | Adds Markdown syntax and HTML tags | Turns it on | — | Only when a page is measured in characters | Shown when characters are shown or measure a page |
| Show character count | off | — | — | — | — | — | Shows characters in the status bar and sidebar panel |
| Show page count | off | — | — | — | — | Shows them | In the status bar and sidebar panel |
| Page unit | words | — | — | — | — | Measures a page in words or characters | |
| Words per page | 250 | — | — | — | — | Size of a page in words | Shown when the page unit is words |
| Characters per page | 1500 | — | — | — | — | Size of a page in characters | Shown when the page unit is characters |
| Show status bar item | on | — | — | — | — | — | Shows the count in the status bar. Desktop only |
| Reveal whitespace | off | — | — | — | — | — | Draws a mark for each space, tab and line break in the editor |
| Whitespace reveal scope | counted region | — | — | — | — | — | Draws the marks in the region or the whole note. Shown when reveal is on |
| Default countdown | 25 | — | — | — | — | — | Minutes the countdown starts from |
| Keep timer across restarts | off | — | — | — | — | — | Saves the timer and brings it back paused |

## Order of precedence

When more than one way of choosing a region is in place, Word Census uses the first of these that applies to the note:

1. **Start and end markers.** `<!-- word count start -->` and `<!-- word count end -->`.
2. **A `heading:` line in a `wordcount` block** in the note.
3. **The note's `word-count-heading` property.**
4. **The heading in the settings.**
5. **The whole note.**

Markers beat every heading. Among headings, the most specific wins: block, then property, then setting. If a note has several `wordcount` blocks, the first one with a heading is used.

The exception is a `wordcount` block's own count. It always counts under its own `heading:`, even when the note has markers, so it can differ from the status bar and sidebar.

If the chosen heading isn't in the note, Word Census shows "Region not found" and does not fall back to a lower step.

## Changelog

Only changes to how something you already use behaves are listed here.

### 1.1.0

- "Heading not found" now reads "Region not found".
- Inline code is no longer counted by default, so a note that has some counts lower than before. Turn on **Include inline code** to count it.
- A `<!--` or `%%` inside inline code no longer starts a comment and hides the words after it.
- Comments are now worked out from the whole note. A comment that starts outside the counted region hides the part of it inside.
- A writing session saved by 1.0.x remembers one starting figure, which counted inline code. Its "Words written" can drop, even below zero, until you reset the session.

## Installation

To simplest way is to search for Word Census when browsing the community plugins in your vault. Install and enable, then peruse the settings to get yourself set up.

To install it by hand, download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/lvnacy-notes/wordcensus/releases) once one is published, put them in `<your vault>/.obsidian/plugins/wordcensus/`, and enable the plugin under **Settings → Community plugins**.

Word Census needs Obsidian 1.13.0 or later.

## Development

Requires Node 24 or later and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev          # rebuild on change
pnpm test         # run the tests
pnpm lint
pnpm typecheck
pnpm build        # typecheck, then a production build into dist/
```

The design and its reasoning are in [docs/SPEC.md](docs/SPEC.md), and the testing approach is in [docs/TESTING.md](docs/TESTING.md).

## Contributing

This project is **not accepting pull requests at this time.** Please don't open one; it will be closed without review. This may change later, and this section will be updated if it does.

## License

[MIT](LICENSE) © 2026 L V N A C Y