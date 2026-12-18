/** A point in the book's DOM: a text node and a character offset in it. */
export interface TextPoint {
	node: Text;
	offset: number;
}

export interface SpokenWord {
	start: TextPoint;
	end: TextPoint;
}

export interface Passage {
	/** What is sent to the voice. Its whitespace tokens are the words below, in
	 *  order, which is how the aligner's word_index finds its place on the page. */
	text: string;
	words: SpokenWord[];
	/** No more text after this passage in the section. */
	last: boolean;
}

const BLOCKS = new Set([
	'ADDRESS',
	'ARTICLE',
	'ASIDE',
	'BLOCKQUOTE',
	'BODY',
	'DD',
	'DIV',
	'DL',
	'DT',
	'FIGCAPTION',
	'FIGURE',
	'FOOTER',
	'H1',
	'H2',
	'H3',
	'H4',
	'H5',
	'H6',
	'HEADER',
	'HR',
	'LI',
	'MAIN',
	'NAV',
	'OL',
	'P',
	'PRE',
	'SECTION',
	'TABLE',
	'TD',
	'TH',
	'TR',
	'UL'
]);
const SILENT = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'RT', 'RP', 'TEMPLATE']);

function blockOf(node: Node): Node | null {
	for (let n = node.parentNode; n; n = n.parentNode)
		if (BLOCKS.has(n.nodeName.toUpperCase())) return n;
	return null;
}

function silent(node: Node): boolean {
	for (let n = node.parentNode; n; n = n.parentNode)
		if (SILENT.has(n.nodeName.toUpperCase())) return true;
	return false;
}

/**
 * The words from `from` onwards in `root`, about `max` of them. It reads on
 * to the end of the paragraph it is in at `max`, so a passage never stops
 * mid-sentence, but never past twice `max`.
 *
 * The text is built character by character with a map back to the DOM, so a
 * word split across elements (a drop cap, an italic suffix) is still one word.
 */
export function readPassage(root: Node, from: Range, max: number): Passage {
	const doc = root.ownerDocument ?? (root as Document);
	const walker = doc.createTreeWalker(root, 0x4 /* NodeFilter.SHOW_TEXT */);
	const span = doc.createRange();
	span.setStart(from.startContainer, from.startOffset);
	span.setEndAfter(root.lastChild ?? root);

	let text = '';
	const map: TextPoint[] = [];
	let block: Node | null | undefined;
	let words = 0;
	let last = true;

	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		const node = n as Text;
		if (!span.intersectsNode(node) || silent(node)) continue;
		const b = blockOf(node);
		if (block !== undefined && b !== block) {
			if (words >= max * 2 || (words >= max && /\S/.test(node.data))) {
				last = false;
				break;
			}
			text += '\n\n';
			map.push(map[map.length - 1], map[map.length - 1]);
		}
		block = b;
		const start = node === from.startContainer ? from.startOffset : 0;
		for (let i = start; i < node.data.length; i++) {
			const ch = node.data[i];
			if (/\S/.test(ch) && (text.length === 0 || /\s/.test(text[text.length - 1]))) words++;
			text += ch;
			map.push({ node, offset: i });
		}
	}

	const spoken: SpokenWord[] = [];
	for (const m of text.matchAll(/\S+/g)) {
		const a = map[m.index];
		const z = map[m.index + m[0].length - 1];
		spoken.push({ start: a, end: { node: z.node, offset: z.offset + 1 } });
	}
	return { text: text.trim(), words: spoken, last };
}

export function wordRange(w: SpokenWord): Range {
	const r = w.start.node.ownerDocument.createRange();
	r.setStart(w.start.node, w.start.offset);
	r.setEnd(w.end.node, w.end.offset);
	return r;
}

/** Where the next passage starts: just after this one's last word. */
export function after(p: Passage): Range | null {
	const w = p.words[p.words.length - 1];
	if (!w) return null;
	const r = w.end.node.ownerDocument.createRange();
	r.setStart(w.end.node, w.end.offset);
	return r;
}
