import type { Component } from 'svelte';
import type { ResultItem } from './results.js';

export interface ActionRow {
	key: string;
	title: string;
	hint?: string;
	icon?: Component;
	run: () => void;
}

export type Row = ResultItem | ActionRow;
export const isLink = (r: Row): r is ResultItem => 'href' in r;

export interface RowSection {
	key: string;
	label?: string;
	rows: Row[];
	/** Short links side by side instead of a list. */
	tiles?: boolean;
	/** Titles as posters. */
	posters?: boolean;
	/** Also say which titles are in the library; a library search only marks the missing ones. */
	showOwned?: boolean;
	/** The rows are of different kinds, so each says which. */
	mixed?: boolean;
	/** Beside the heading. */
	action?: { label: string; run: () => void };
}

/** The part of a title that was typed, for emphasis. */
export function highlight(text: string, q: string): [before: string, hit: string, after: string] {
	const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
	return i < 0
		? [text, '', '']
		: [text.slice(0, i), text.slice(i, i + q.length), text.slice(i + q.length)];
}

/** Whether rows need their kind spelled out, or the heading already says it. */
export function namesKinds(s: RowSection): boolean {
	return !!s.mixed || new Set(s.rows.filter(isLink).map((r) => r.kind)).size > 1;
}
