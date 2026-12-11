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

- **Between markers.** Wrap the part you want counted in `<!-- word count start -->` and `<!-- word count end -->`. A note can hold several pairs, and their counts are added together.
- **Under a heading.** Name a heading and Word Census counts everything beneath it, subheadings included, until the next heading of the same or a higher level. Set one heading globally in the settings, or override it for a single note with a `word-count-heading` property or a `heading:` line in a `wordcount` block in that note. A block's heading wins over the property, which wins over the setting, and the status bar and sidebar follow it.
- **Whole note.** With neither in place, the whole note is counted.

Markers take precedence over a heading. A heading that can't be found shows "Region not found" instead of quietly counting the whole note.

### What counts as a word

Frontmatter, comments (`<!-- -->` and `%% %%`), Markdown syntax and link URLs are never counted. Link text is. Three things are up to you:

- **Include code blocks** (off by default): words inside fenced code blocks.
- **Include footnotes** (on by default): the text of footnote definitions.
- **Include embeds** (off by default): the text of embed links.

Hyphenated words and contractions count as one word. Chinese, Japanese, Thai and other scripts written without spaces are segmented properly where the device supports it.

### Sidebar panel and timers

Open it with the **Open word count panel** command. It shows the region's count and which mode matched, an analog clock, and three timers that run independently of one another:

- **Stopwatch** for elapsed time.
- **Countdown** that stops at zero and tells you it's finished. The default length is configurable.
- **Session** that binds to the note you start it in and tracks words written and words per minute, counting only the time it was running. It follows the note if you rename or move it. If the note is deleted, the session ends and keeps its final figures until you reset it.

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

### Status bar

On desktop, the status bar shows the active note's count. It can be turned off in the settings.

### A record of your sessions

Turn on **Record session history** to keep a record of every Session-mode run, which you can export or query. See [Session history](#session-history). It is off by default.

## Session history

### What is recorded

Each session stores:

- when it started and ended, how long it ran, and how much of that time Obsidian was unfocused or in the background
- the note, how its region was found, and the counting settings it started with
- words and four character figures at the start and the end, the change in each, words per minute and an estimated page count
- one segment for each stretch of running time in one app state, with the counts at each end of it

Stopwatch and countdown runs are not recorded. A session keeps the counting settings and the heading it started with until it is reset. The note's text is not stored.

- A figure that could not be read, for instance while the region is not found, is empty rather than zero.
- A paused session keeps the figures of its pause until it resumes or ends. When it ends, its final figures are the note's counts at that moment, so edits made while it was paused are included, as they are in the panel. No segment includes them.
- Adding or removing region markers during a session flags it, because its figures then cover different text.
- A session ends when it is reset, when its note is deleted, when recording is turned off, or when Obsidian closes with **Keep timer across restarts** off.
- After a crash or a forced close, a session comes back paused if that setting is on. Otherwise it is ended at the last time it is known to have been running.
- Turning recording on during a session asks whether to restart it, or to record from the next one.

### Character figures

Characters are counted two ways, each with and without spaces:

- **Plain:** with Markdown syntax, HTML tags and the backslash of an escaped character removed.
- **Formatted:** with them kept.

Frontmatter, comments, link URLs and `wordcount` blocks are never counted, and the counting settings apply. A run of whitespace counts as one space. An emoji counts as one character.

### Where it is kept

Each device writes one file, `history-<device id>.db`, in the plugin folder (`<your vault>/.obsidian/plugins/wordcensus/`). A copy of the session under way is also kept in the device's local storage. Closing Obsidian without warning loses only the running time since that copy was last saved: about a minute at most while Obsidian is in use, or the time since it went to the background.

**Syncing.** Word Census does not sync these files. They travel only as far as your sync tool carries files in the plugin folder. Where they do arrive, queries and exports include every device's sessions. Each device deletes and prunes only its own.

If this device's file cannot be read, it is renamed, never deleted, and a new one is started. If it was written by a newer version of the plugin, it is left untouched, recording is off and the query API reports why.

### Retention

**Keep history for** offers 30, 60 or 90 days (the default), or 6, 9 or 12 months. Older sessions are deleted.

**Cutoff.** The cutoff is the current local date and time minus the period. A session is kept while its `ended_at` is on or after the cutoff.

- Day periods subtract calendar days in local time.
- Month periods subtract calendar months in local time.
- When the earlier month has no such day, the cutoff uses that month's last day: 31 August minus 6 months is the last day of February, and 29 February minus 12 months is 28 February.

A session that has not ended is never deleted; its retention period starts when it ends. Shortening the period deletes the sessions that fall outside it at once.

**Clear history** deletes the sessions recorded on this device, after asking. History recorded on other devices stays until it is cleared there. While a session is being recorded, you can keep that one or delete it too.

### Export

**Export history** writes any of these into a vault folder you choose. A new folder is created if needed, and an existing file is never overwritten.

| File | Contents |
|------|----------|
| `<name>.sqlite` | The history of every device file that can be read, in one SQLite database |
| `<name>-sessions.csv` | The `v1_sessions` view |
| `<name>-segments.csv` | The `v1_segments` view |

The CSV files are UTF-8 with a header row and CRLF line endings. Times are epoch milliseconds. ISO 8601 (UTC) copies, `started_at_iso`, `ended_at_iso` and, for sessions, `last_active_at_iso`, are inserted after the last time column. So that spreadsheets do not read it as a formula, a text value that begins with `=`, `+`, `-` or `@` gets a leading single quote. Numbers and the SQLite copy are unchanged.

## Query API

Scripts, such as DataviewJS blocks, can read the history. The API cannot change it.

```js
const api = app.plugins.plugins.wordcensus?.api?.v1;
const rows = await api.query(
  "SELECT date(started_at / 1000, 'unixepoch') AS day, SUM(net_words) AS words FROM v1_sessions GROUP BY day ORDER BY day"
);
dv.table(["Day", "Words"], rows.map(r => [r.day, r.words]));
```

`api` is undefined while the plugin is loading. `api.versions` lists the versions available, now `["v1"]`.

### Version 1

| Method | Returns |
|--------|---------|
| `query(sql, params?)` | A promise of an array of plain row objects. `sql` is a single `SELECT` or `WITH` statement; anything else is rejected. `params` is a positional array |
| `sessions({ from, to, path })` | A promise of `v1_sessions` rows, oldest start first. Every field is optional. `from` and `to` are epoch milliseconds, inclusive, compared with `ended_at`, or `last_active_at` for a session that has not ended. `path` matches `note_path` exactly |

With no history yet, both return an empty array. Query the `v1_` views only: the tables behind them may change in any release. A version's views and methods keep their meaning for as long as the version is offered, and a version is removed only in a major release, after this page says so.

### `v1_sessions`

One row per session. A column that could not be determined is null. While `ended_at` is null, the figures are those as of `last_active_at`.

| Column | Type | Meaning |
|--------|------|---------|
| `id` | text | The session's id |
| `device_id` | text | The device that recorded it |
| `started_at` | integer | First start, epoch milliseconds |
| `ended_at` | integer | When it ended; null while it can still resume |
| `last_active_at` | integer | The latest time it is known to have been running |
| `running_ms` | integer | Running time, paused time excluded |
| `unfocused_ms`, `background_ms` | integer | The parts of `running_ms` spent unfocused and in the background |
| `note_path`, `note_title` | text | The session's note |
| `region_mode` | text | `note`, `sentinel` or `heading` |
| `heading` | text | The heading counted under, in heading mode |
| `baseline_words`, `final_words`, `net_words` | integer | Words at the start and the end, and the change |
| `words_per_minute` | real | `net_words` over `running_ms`, not rounded; 0 when the change is negative |
| `baseline_characters`, `final_characters`, `net_characters` | integer | Plain form, spaces included |
| `baseline_characters_no_spaces`, `final_characters_no_spaces`, `net_characters_no_spaces` | integer | Plain form, no spaces |
| `baseline_characters_formatted`, `final_characters_formatted`, `net_characters_formatted` | integer | Formatted form, spaces included |
| `baseline_characters_formatted_no_spaces`, `final_characters_formatted_no_spaces`, `net_characters_formatted_no_spaces` | integer | Formatted form, no spaces |
| `words_per_page` | integer | Words per page when the session started |
| `pages` | integer | Estimated pages in `final_words`, rounded up |
| `include_code_blocks`, `include_footnotes`, `include_embeds` | integer | The session's counting settings, 0 or 1 |
| `flag_reason` | text | `markers_added`, `markers_removed`, both joined by a comma, or null |

### `v1_segments`

One row per stretch of running time in one app state.

| Column | Type | Meaning |
|--------|------|---------|
| `session_id` | text | The session |
| `seq` | integer | Order within the session, from 1 |
| `app_state` | text | `active`, `unfocused` or `background` |
| `started_at`, `ended_at` | integer | Epoch milliseconds |
| `running_ms` | integer | Length of the stretch |
| `start_words`, `end_words` | integer | Words at each end |
| `start_characters`, `end_characters` | integer | Plain form, spaces included |
| `start_characters_no_spaces`, `end_characters_no_spaces` | integer | Plain form, no spaces |
| `start_characters_formatted`, `end_characters_formatted` | integer | Formatted form, spaces included |
| `start_characters_formatted_no_spaces`, `end_characters_formatted_no_spaces` | integer | Formatted form, no spaces |

`unfocused` and `background` are as the system reports them. On macOS, a minimized or covered window may count as `unfocused`.

## Settings

| Setting | What it does |
|---------|--------------|
| Heading | Count only the words under this heading when a note has no markers. Leave blank to count the whole note. |
| Include code blocks | Count words inside fenced code blocks. |
| Include footnotes | Count the text of footnote definitions. |
| Include embeds | Count the text of embed links. |
| Default countdown | Minutes the countdown starts from. |
| Keep timer across restarts | Save the timer and bring it back, paused, when Obsidian reopens. |
| Record session history | Save each Session-mode run to a history file on this device. Off by default. |
| Keep history for | How long a session is kept after it ends. 90 days by default. |
| Export history | Write the history to files in the vault. |
| Clear history | Delete the sessions recorded on this device. |
| Show status bar item | Show the word count in the status bar. Desktop only. |

## Order of precedence

When more than one way of choosing a region is in place, Word Census uses the first of these that applies to the note:

1. **Start and end markers.** `<!-- word count start -->` and `<!-- word count end -->`.
2. **A `heading:` line in a `wordcount` block** in the note.
3. **The note's `word-count-heading` property.**
4. **The heading in the settings.**
5. **The whole note.**

Markers beat every heading. Among headings, the most specific wins: block, then property, then setting. If a note has several `wordcount` blocks, the first one with a heading is used.

The exception is a `wordcount` block's own count. It always counts under its own `heading:`, even when the note has markers, so it can differ from the status bar and sidebar.

If the chosen heading isn't in the note, Word Census shows "Heading not found" and does not fall back to a lower step.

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