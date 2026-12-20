/** @file Tests the plain and formatted character counts. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { countCharacters } from './characters';
import { countText } from './count';
import { DEFAULT_COUNT_OPTIONS, type CountOptions } from '../types';

/**
 * Counts a text and states what it should count as in each form, spelled out
 * as strings so that each expectation can be read.
 *
 * @param text - The Markdown to count.
 * @param plain - What the plain form counts.
 * @param formatted - What the formatted form counts.
 * @param options - Changes to the counting options.
 */
function expectForms(
	text: string,
	plain: string,
	formatted: string,
	options: Partial<CountOptions> = {}
): void {
	expect(countCharacters(text, { ...DEFAULT_COUNT_OPTIONS, ...options })).toEqual({
		characters: [...plain].length,
		charactersFormatted: [...formatted].length,
		charactersFormattedNoSpaces: [...formatted.replace(/ /g, '')].length,
		charactersNoSpaces: [...plain.replace(/ /g, '')].length
	});
}

/**
 * Counts the plain form with and without spaces.
 *
 * @param text - The Markdown to count.
 * @returns The two plain figures.
 */
function plainCounts(text: string): [number, number] {
	const counts = countCharacters(text, DEFAULT_COUNT_OPTIONS);
	return [counts.characters, counts.charactersNoSpaces];
}

describe('countCharacters', () => {
	it.each([
		['an empty region', ''],
		['whitespace only', ' \n\n\t '],
		['frontmatter only', '---\ntitle: x\n---\n']
	])('counts %s as nothing', (_name, text) => {
		expectForms(
			text,
			'',
			''
		);
	});

	it('counts each run of whitespace as one space and drops the ends', () => {
		expectForms(
			'  one \t two\r\n\r\nthree  \n',
			'one two three',
			'one two three'
		);
	});

	it('counts code points, so a character outside the Basic Multilingual Plane is one', () => {
		expect(plainCounts('a 😀 𠮷')).toEqual([5, 3]);
	});

	it.each([
		[
			'a heading',
			'## Title',
			'Title',
			'## Title'
		],
		[
			'a closing heading sequence',
			'## Title ##',
			'Title',
			'## Title ##'
		],
		[
			'bold',
			'a **bold** word',
			'a bold word',
			'a **bold** word'
		],
		[
			'italics with asterisks and underscores',
			'*one* _two_',
			'one two',
			'*one* _two_'
		],
		[
			'nested emphasis',
			'***both*** and **_these_**',
			'both and these',
			'***both*** and **_these_**'
		],
		[
			'bold across two lines',
			'**one\ntwo**',
			'one two',
			'**one two**'
		],
		[
			'strikethrough and highlight',
			'~~gone~~ ==kept==',
			'gone kept',
			'~~gone~~ ==kept=='
		],
		[
			'inline code',
			'run `a ** b` now',
			'run a ** b now',
			'run `a ** b` now'
		],
		[
			'a list',
			'- one\n* two\n1. three\n2) four',
			'one two three four',
			'- one * two 1. three 2) four'
		],
		[
			'tasks',
			'- [ ] open\n- [x] done',
			'open done',
			'- [ ] open - [x] done'
		],
		[
			'a blockquote',
			'> > quoted\n> more',
			'quoted more',
			'> > quoted > more'
		],
		[
			'a callout',
			'> [!note]- Title\n> body',
			'Title body',
			'> [!note]- Title > body'
		],
		[
			'a table',
			'| a | b |\n| --- | :-: |\n| 1 | 2 |',
			'a b 1 2',
			'| a | b | | --- | :-: | | 1 | 2 |'
		],
		[
			'horizontal rules',
			'a\n\n---\n\n* * *\n\n___\nb',
			'a b',
			'a --- * * * ___ b'
		],
		[
			'a Markdown link',
			'see [here](https://example.com/page).',
			'see here.',
			'see [here]().'
		],
		[
			'a link with parentheses in its URL',
			'[wiki](https://example.com/a_(b)) end',
			'wiki end',
			'[wiki]() end'
		],
		[
			'a link with a title',
			'[a](b.md "title")',
			'a',
			'[a]()'
		],
		[
			'a reference link and its definition',
			'[here][ref]\n\n[ref]: https://example.com',
			'here',
			'[here][]'
		],
		[
			'a wikilink',
			'[[Target note]]',
			'Target note',
			'[[Target note]]'
		],
		[
			'a wikilink with an alias',
			'[[target|alias]]',
			'alias',
			'[[|alias]]'
		],
		[
			'a wikilink with an escaped alias separator in a table',
			'| [[target\\|alias]] |\n| --- |',
			'alias',
			'| [[\\|alias]] | | --- |'
		],
		[
			'an autolink',
			'at <https://example.com>.',
			'at .',
			'at <>.'
		],
		[
			'a bare URL before punctuation',
			'at https://example.com/a. Then',
			'at . Then',
			'at . Then'
		],
		[
			'a block id',
			'A line. ^abc-1',
			'A line.',
			'A line. ^abc-1'
		],
		[
			'HTML tags',
			'<span class="x">word</span><br/>',
			'word',
			'<span class="x">word</span><br/>'
		],
		[
			'URLs in HTML attributes',
			'<a href="https://example.com" title="t">x</a> <img src=\'a.png\'>',
			'x',
			'<a href="" title="t">x</a> <img src=\'\'>'
		],
		[
			'escaped characters',
			'\\*not bold\\* and \\# not a heading',
			'*not bold* and # not a heading',
			'\\*not bold\\* and \\# not a heading'
		],
		[
			'an escaped pipe in a table',
			'| a \\| b |\n| --- |',
			'a | b',
			'| a \\| b | | --- |'
		]
	])('handles %s in both forms', (_name, text, plain, formatted) => {
		expectForms(
			text,
			plain,
			formatted,
			{ includeInlineCode: true }
		);
	});

	it.each([
		['an unpaired marker', '2 * 3 = 6 and a ** b'],
		['underscores inside words', 'snake_case_name and __init'],
		['a pipe outside a table', 'a | b'],
		['asterisks around spaces', 'a * b * c'],
		['a less-than sign', 'if a < b and c > d'],
		['brackets that are not a link', 'an [aside] here']
	])('keeps %s, which is not formatting', (_name, text) => {
		expectForms(
			text,
			text,
			text
		);
	});

	it.each([
		['HTML comments', 'a <!-- hidden --> b'],
		['Obsidian comments', 'a %% hidden %% b'],
		['sentinel markers', 'a <!-- word count start --> b']
	])('never counts %s', (_name, text) => {
		expectForms(
			text,
			'a b',
			'a b'
		);
	});

	it('leaves out frontmatter and wordcount blocks in both forms', () => {
		expectForms(
			'---\na: 1\n---\nbody\n```wordcount\nheading: x\n```',
			'body',
			'body',
			{ includeCodeBlocks: true }
		);
	});

	it('leaves out fenced code unless it is included', () => {
		expectForms(
			'a\n```js\nlet x = 1;\n```\nb',
			'a b',
			'a b'
		);
	});

	it('counts included code as written, with fence lines in the formatted form only', () => {
		expectForms(
			'```js\n// **not** [a](b) %% x %%\n```',
			'// **not** [a](b) %% x %%',
			'```js // **not** [a](b) %% x %% ```',
			{ includeCodeBlocks: true }
		);
	});

	it('counts an unclosed fence without a closing line', () => {
		expectForms(
			'~~~\ncode',
			'code',
			'~~~ code',
			{ includeCodeBlocks: true }
		);
	});

	it('counts footnotes by default, with their markers in the formatted form', () => {
		expectForms(
			'Claim.[^1] More^[an aside].\n\n[^1]: Source.',
			'Claim. Morean aside. Source.',
			'Claim.[^1] More^[an aside]. [^1]: Source.'
		);
	});

	it('leaves out footnotes, markers and all, when they are excluded', () => {
		expectForms(
			'Claim.[^1] More^[an aside].\n\n[^1]: Source.\n    continued',
			'Claim. More.',
			'Claim. More.',
			{ includeFootnotes: false }
		);
	});

	it('leaves out embeds unless they are included', () => {
		expectForms(
			'a ![[Note|size]] ![alt](x.png) b',
			'a b',
			'a b'
		);
	});

	it('counts included embeds by their text, with brackets in the formatted form', () => {
		expectForms(
			'![[Note]] ![[pic.png|300]] ![alt](x.png)',
			'Note 300 alt',
			'![[Note]] ![[|300]] ![alt]()',
			{ includeEmbeds: true }
		);
	});

	it('counts an image inside a link', () => {
		expectForms(
			'[![alt](a.png)](https://example.com)',
			'alt',
			'[![alt]()]()',
			{ includeEmbeds: true }
		);
	});

	it('removes formatting inside a link label', () => {
		expectForms(
			'[**bold** and `code`](x)',
			'bold and code',
			'[**bold** and `code`]()',
			{ includeInlineCode: true }
		);
	});

	it('does not treat characters used as placeholders as part of the text', () => {
		expectForms(
			'a﷐0﷑b `c`',
			'a0b c',
			'a0b `c`',
			{ includeInlineCode: true }
		);
	});

	it.each([
		[
			'a backtick inside an Obsidian comment',
			'%% it`s hidden %% shown `x`',
			'shown x',
			'shown `x`'
		],
		[
			'a backtick inside an HTML comment',
			'<!-- a ` --> b `c`',
			'b c',
			'b `c`'
		],
		[
			'a comment marker inside code',
			'`%%` still shown',
			'%% still shown',
			'`%%` still shown'
		]
	])('lets whichever of a comment and a code span opens first hold %s', (
		_name,
		text,
		plain,
		formatted
	) => {
		expectForms(
			text,
			plain,
			formatted,
			{ includeInlineCode: true }
		);
	});

	it.each([
		[
			'code and its backticks',
			'run `a b` now',
			'run now',
			'run now'
		],
		[
			'a comment marker inside it',
			'`%%` still shown',
			'still shown',
			'still shown'
		],
		[
			'code inside a link label',
			'[see `x`](url)',
			'see',
			'[see ]()'
		]
	])('leaves out inline %s while inline code is excluded', (
		_name,
		text,
		plain,
		formatted
	) => {
		expectForms(
			text,
			plain,
			formatted
		);
	});

	it.each([
		[
			'an HTML comment',
			'a <!-- b c --> d',
			'a b c d',
			'a <!-- b c --> d'
		],
		[
			'an Obsidian comment',
			'a %% **b** %% d',
			'a b d',
			'a %% **b** %% d'
		],
		[
			'a fence inside a comment',
			'a\n%%\n```\nx\n```\n%%\nd',
			'a d',
			'a %% %% d'
		]
	])('counts %s when comments are included', (
		_name,
		text,
		plain,
		formatted
	) => {
		expectForms(
			text,
			plain,
			formatted,
			{ includeComments: true }
		);
	});

	it('never counts a sentinel marker, even inside an included comment', () => {
		expectForms(
			'%% a <!-- word count start --> b %%',
			'a b',
			'%% a b %%',
			{ includeComments: true }
		);
	});

	it('leaves out inline code inside an included comment while inline code is excluded', () => {
		expectForms(
			'%% a `b` %%',
			'a',
			'%% a %%',
			{ includeComments: true }
		);
	});

	it.each([
		[
			'across the lines of a paragraph',
			'**a\nb** ==c\nd==',
			'a b c d'
		],
		[
			'not across a blank line',
			'**a\n\nb** ~~c\n \nd~~',
			'**a b** ~~c d~~'
		],
		[
			'inside one another',
			'**a ~~b ==c== d~~ e**',
			'a b c d e'
		],
		[
			'not for underscores inside words',
			'a__b__c __d__',
			'a__b__c d'
		],
		[
			'not for markers with a space inside',
			'a ** b ** c',
			'a ** b ** c'
		]
	])('removes paired markers %s', (_name, text, plain) => {
		expect(plainCounts(text)).toEqual([plain.length, plain.replace(/ /g, '').length]);
	});

	it.each([
		'**',
		'__',
		'~~',
		'=='
	])('stays quick on a long paragraph of unmatched %s markers', (marker) => {
		const text = `${ marker }a `.repeat(20_000);
		const started = performance.now();

		const [characters] = plainCounts(text);

		expect(performance.now() - started).toBeLessThan(1000);
		expect(characters).toBe(text.trim().length);
	});

	it('is returned by the combined count alongside the words', () => {
		expect(countText('**two** words')).toEqual({
			characters: 9,
			charactersFormatted: 13,
			charactersFormattedNoSpaces: 12,
			charactersNoSpaces: 8,
			words: 2
		});
	});
});
