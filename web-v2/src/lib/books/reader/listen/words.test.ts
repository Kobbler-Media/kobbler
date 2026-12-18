// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { after, readPassage, wordRange } from './words.js';

function doc(html: string): Document {
	const d = document.implementation.createHTMLDocument('t');
	d.body.innerHTML = html;
	return d;
}

function startOf(d: Document, node: Node = d.body, offset = 0): Range {
	const r = d.createRange();
	r.setStart(node, offset);
	return r;
}

describe('readPassage', () => {
	it.each([
		['paragraphs as blank-line breaks', '<p>One two.</p><p>Three.</p>', 'One two.\n\nThree.'],
		[
			'a word split across elements as one word',
			'<p><b>W</b>ord and <i>more</i>.</p>',
			'Word and more.'
		],
		[
			'nothing from scripts, styles or ruby text',
			'<p>Kan<ruby>ji<rt>x</rt></ruby> ok</p><style>p{}</style>',
			'Kanji ok'
		],
		['an empty section as no text', '<div> </div>', '']
	])('reads %s', (_, html, want) => {
		const d = doc(html);
		expect(readPassage(d.body, startOf(d), 100).text).toBe(want);
	});

	it('starts mid-paragraph where the page starts', () => {
		const d = doc('<p>Skip this. Read this.</p>');
		const t = d.body.querySelector('p')!.firstChild!;
		expect(readPassage(d.body, startOf(d, t, 11), 100).text).toBe('Read this.');
	});

	it('finishes the paragraph it is in once it has enough words', () => {
		const d = doc('<p>a b c d</p><p>e f</p>');
		const p = readPassage(d.body, startOf(d), 2);
		expect([p.text, p.last]).toEqual(['a b c d', false]);
	});

	it('maps every whitespace token back to its words on the page', () => {
		const d = doc('<p><b>W</b>ord and more.</p><p>Next</p>');
		const p = readPassage(d.body, startOf(d), 100);
		expect(p.text.split(/\s+/).length).toBe(p.words.length);
		expect(p.words.map((w) => wordRange(w).toString())).toEqual(['Word', 'and', 'more.', 'Next']);
	});

	it('carries on after the last word read', () => {
		const d = doc('<p>a b</p><p>c d</p><p>e</p>');
		const first = readPassage(d.body, startOf(d), 1);
		const second = readPassage(d.body, after(first)!, 1);
		expect([first.text, second.text, second.last]).toEqual(['a b', 'c d', false]);
	});
});
