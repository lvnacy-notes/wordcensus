/**
 * @file Shared Markdown patterns. A global pattern is for `String.prototype.replace`
 * only. Imports nothing from Obsidian.
 */

/** An autolink (`<https://...>`). */
export const AUTOLINK = /<(?:https?|ftp|mailto):[^>\s]*>/gi;

/** A trailing block id (`^id`). */
export const BLOCK_ID = /(?:^|[ \t])\^[A-Za-z0-9-]+[ \t]*$/gm;

/** Leading blockquote markers on a line. */
export const BLOCKQUOTE = /^[ \t]*(?:>[ \t]*)+/gm;

/** A leading callout marker (`[!type]`) with an optional fold token. */
export const CALLOUT = /^[ \t]*\[![^\]\n]*\][+-]?[ \t]*/gm;

/** A wikilink embed (`![[target]]`). Group 1 is the inner text. */
export const EMBED_WIKILINK = /!\[\[([^\]\n]*)\]\]/g;

/**
 * A fence opener: three or more backticks or tildes at any indent. Group 1 is
 * the fence; group 2 is the rest of the line (the info string).
 */
export const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})(.*)$/;

/** A footnote reference (`[^id]`). */
export const FOOTNOTE_REFERENCE = /\[\^[^\]\s]+\]/g;

/** Frontmatter at the very start of the text, closed by `---` or `...`. */
export const FRONTMATTER = /^---[ \t]*\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*(?:\n|$)/;

/** An HTML opening or closing tag. */
export const HTML_TAG = /<\/?[A-Za-z][^>\n]*>/g;

/**
 * An inline code span: a run of backticks closed by an equal run on the same
 * line. Group 1 is the backtick run; group 2 is the code. Sticky, so it matches
 * only at `lastIndex`.
 */
export const INLINE_CODE = /(`+)((?:[^`\n]|(?!\1(?!`))`)+?)\1(?!`)/y;

/** An inline footnote (`^[text]`). Group 1 is its text. */
export const INLINE_FOOTNOTE = /\^\[([^\]\n]*)\]/g;

/** A link reference definition line (`[id]: url`), excluding footnote definitions. */
export const LINK_REFERENCE_DEFINITION = /^[ \t]{0,3}\[(?!\^)[^\]\n]+\]:[ \t]*\S.*$/gm;

/** An inline Markdown link (`[label](url)`). Group 1 is the label. */
export const MARKDOWN_LINK = /\[([^\]\n]*)\]\((?:<[^>\n]*>|(?:[^()\n]|\([^()\n]*\))*)\)/g;

/** A reference-style link (`[label][ref]`). Group 1 is the label. */
export const REFERENCE_LINK = /\[([^\]\n]+)\]\[[^\]\n]*\]/g;

/** The sentinel comment that starts a counted region. */
export const SENTINEL_START = '<!-- word count start -->';

/** The sentinel comment that ends a counted region. */
export const SENTINEL_END = '<!-- word count end -->';

/** A word count sentinel comment. Group 1 is `start` or `end`. */
export const SENTINEL = /<!--\s*word\s+count\s+(start|end)\s*-->/gi;

/** A wikilink (`[[target|alias]]`). Group 1 is the inner text. */
export const WIKILINK = /\[\[([^\]\n]*)\]\]/g;