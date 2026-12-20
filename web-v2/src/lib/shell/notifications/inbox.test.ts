import { describe, expect, it } from 'vitest';
import type { UserNotification } from '#lib/api/types.js';
import { merge, nextOffset } from './inbox.js';

const n = (id: number, read = false): UserNotification => ({
	id: String(id),
	title: 'T' + id,
	message: '',
	entity_type: null,
	entity_id: null,
	entity_url: null,
	read,
	created_at: `2026-12-${String(id).padStart(2, '0')}T00:00:00Z`
});
const ids = (l: UserNotification[]) => l.map((x) => x.id);

describe('nextOffset', () => {
	it.each([
		[false, 3],
		[true, 1]
	])('unread only: %s', (unread, want) =>
		expect(nextOffset([n(3), n(2, true), n(1, true)], unread)).toBe(want)
	);
});

describe('merge', () => {
	it.each([
		['older page', [n(5), n(4)], [n(3), n(2)], ['5', '4', '3', '2']],
		['a new arrival', [n(5), n(4)], [n(6), n(5)], ['6', '5', '4']],
		['nothing new', [n(5)], [], ['5']]
	])('%s', (_, have, page, want) => expect(ids(merge(have, page))).toEqual(want));

	it('takes the fresh copy of a repeat', () => {
		expect(merge([n(5)], [n(5, true)])[0].read).toBe(true);
	});
});
