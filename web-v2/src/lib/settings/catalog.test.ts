import { describe, expect, it, vi } from 'vitest';
import { fieldForError, humanizeError, type FieldKind } from '@koblibs/ui';
import { CATALOG } from './fields.js';
import { PROFILE } from './groups.js';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));

const { ELSEWHERE, hasOwnPage } = await import('./topics.js');

const KINDS: FieldKind[] = ['text', 'secret', 'number', 'toggle', 'select', 'list'];
const sections = CATALOG.groups.flatMap((g) => g.sections);
const fields = sections.flatMap((s) => s.fields ?? []);

describe('settings catalogue', () => {
	it.each(CATALOG.groups.filter((g) => g.admin_only).map((g) => [g.id, g.path] as const))(
		'group %s opens at %s',
		(id, path) => expect(path).toBe(`/settings/${id}`)
	);

	// An empty section is a dead end: "Streaming cache" once listed nothing.
	it.each(sections.map((s) => [s.id, s] as const))('%s has something on its page', (id, s) => {
		expect(
			!!s.fields?.length || hasOwnPage(id) || id in ELSEWHERE || PROFILE.sections.includes(s)
		).toBe(true);
	});

	it('gives casting a page of its own, for the receiver address and the steps', () => {
		expect(hasOwnPage('cast')).toBe(true);
	});

	it('has unique section ids and config keys', () => {
		const ids = sections.map((s) => s.id);
		const keys = fields.map((f) => f.key);
		expect(new Set(ids).size).toBe(ids.length);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('uses known field kinds, with options for every select', () => {
		for (const f of fields) {
			expect(KINDS).toContain(f.kind);
			if (f.kind === 'select') expect(f.options?.length).toBeGreaterThan(0);
		}
	});

	it('only shows a field on another field of its own section', () => {
		for (const s of sections)
			for (const f of s.fields ?? [])
				if (f.show_if) expect(s.fields?.map((x) => x.key)).toContain(f.show_if.key);
	});

	it('writes help as plain sentences, without em dashes', () => {
		for (const t of [
			...CATALOG.groups.flatMap((g) => [g.label, g.help]),
			...sections.flatMap((s) => [s.title, s.help]),
			...fields.flatMap((f) => [f.label, f.help])
		]) {
			expect(t).not.toMatch(/\u2014/);
		}
	});
});

describe('API errors name catalogue fields', () => {
	const fields = CATALOG.groups.flatMap((g) => g.sections.flatMap((s) => s.fields ?? []));
	it.each([
		['activity_limit must be > 0', 'activity_limit', 'Activity items shown must be > 0'],
		[
			'semantic_search_ratio must be between 0.0 and 1.0',
			'semantic_search_ratio',
			'Semantic weight must be between 0.0 and 1.0'
		],
		[
			'media_root_scan_interval_seconds must be between 60 and 86400',
			'media_root_scan_interval_seconds',
			'Full rescan interval must be between 60 and 86400'
		],
		['public URL must start with http', undefined, 'Public URL must start with http']
	])('%s', (msg, key, human) => {
		expect(fieldForError(msg, fields)?.key).toBe(key);
		expect(humanizeError(msg, fields)).toBe(human);
	});
});
