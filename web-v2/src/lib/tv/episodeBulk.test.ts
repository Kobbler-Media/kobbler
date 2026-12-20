import { describe, expect, it } from 'vitest';
import { bulkDone, deleteConfirm, selectionText, tally, wantFirst } from './episodeBulk.js';

const GB = 1024 ** 3;
const ep = (
	id: string,
	o: { disk?: boolean; want?: string; watched?: boolean; size?: number | null } = {}
) => ({
	id,
	is_in_library: !!o.disk,
	want_status: o.want ?? 'none',
	watched: o.watched ?? false,
	file: o.disk
		? { file_size: o.size ?? null, quality: null, release_title: null, file_name: id + '.mkv' }
		: null
});

const eps = [
	ep('a', { disk: true, size: 2 * GB, watched: true }),
	ep('b', { disk: true, size: 1.5 * GB }),
	ep('c', { want: 'wanted' }),
	ep('d', { want: 'downloading' }),
	ep('e'),
	ep('f', { want: 'skipped' }),
	ep('g', { want: 'search_failed' })
];

describe('tally', () => {
	it('counts what each action would touch', () => {
		expect(tally(eps)).toEqual({
			count: 7,
			onDisk: 2,
			bytes: 3.5 * GB,
			missing: 2,
			wanted: 3,
			watched: 1
		});
	});
	it('treats a file with no size as zero bytes', () => {
		expect(tally([ep('x', { disk: true, size: null })]).bytes).toBe(0);
	});
	it('is all zeros for nothing', () => {
		expect(tally([])).toEqual({ count: 0, onDisk: 0, bytes: 0, missing: 0, wanted: 0, watched: 0 });
	});
});

describe('selectionText', () => {
	it.each([
		[eps.slice(0, 2), { count: '2 episodes', detail: 'Season 5 · 2 files on disk, 3.5 GB' }],
		[eps.slice(1, 2), { count: '1 episode', detail: 'Season 5 · 1 file on disk, 1.5 GB' }],
		[eps.slice(2, 4), { count: '2 episodes', detail: 'Season 5 · none on disk' }]
	])('%#', (sel, want) => {
		expect(selectionText(tally(sel), 'Season 5')).toEqual(want);
	});
});

describe('wantFirst', () => {
	it('leads with Want when something selected is missing', () => {
		expect(wantFirst(tally(eps))).toBe(true);
		expect(wantFirst(tally(eps.slice(0, 2)))).toBe(false);
	});
});

describe('deleteConfirm', () => {
	it('names the files and the space they free', () => {
		expect(deleteConfirm('delete_files', tally(eps), 'Season 5', 'The Bear')).toEqual({
			title: 'Delete 2 files from Season 5?',
			message:
				'This frees 3.5 GB. The episodes stay in the show as missing, so you can want them again later.',
			confirmLabel: 'Delete 2 files'
		});
	});
	it('says when removed episodes take files with them', () => {
		expect(deleteConfirm('delete_episodes', tally(eps), 'Season 5', 'The Bear')).toEqual({
			title: 'Remove 7 episodes from The Bear?',
			message:
				"Use this for episodes that don't belong to this show. Their 2 files (3.5 GB) are deleted too. This can't be undone.",
			confirmLabel: 'Remove 7 episodes'
		});
	});
	it('speaks of events in a league', () => {
		const names = { show: 'league', episode: 'event' };
		expect(deleteConfirm('delete_files', tally(eps), '2026', 'F1', names).message).toBe(
			'This frees 3.5 GB. The events stay in the league as missing, so you can want them again later.'
		);
		expect(deleteConfirm('delete_episodes', tally(eps), '2026', 'F1', names)).toMatchObject({
			title: 'Remove 7 events from F1?',
			confirmLabel: 'Remove 7 events'
		});
		expect(selectionText(tally(eps), '2026', 'event').count).toBe('7 events');
	});
	it('says when they have no files', () => {
		expect(
			deleteConfirm('delete_episodes', tally(eps.slice(2, 3)), 'Season 5', 'The Bear').message
		).toBe(
			"Use this for episodes that don't belong to this show. None of them have files. This can't be undone."
		);
	});
});

describe('bulkDone', () => {
	it.each([
		[
			'mark_watched',
			{ episodes_affected: 3, files_deleted: 0, auto_want_disabled: false },
			'Marked 3 episodes watched'
		],
		[
			'want',
			{ episodes_affected: 1, files_deleted: 0, auto_want_disabled: false },
			'Wanted 1 episode. Searching now.'
		],
		[
			'unwant',
			{ episodes_affected: 2, files_deleted: 0, auto_want_disabled: true },
			'Stopped looking for 2 episodes. Auto-want is now off so they stay unwanted.'
		],
		[
			'delete_files',
			{ episodes_affected: 2, files_deleted: 2, auto_want_disabled: false },
			'Deleted 2 files'
		],
		[
			'delete_episodes',
			{ episodes_affected: 4, files_deleted: 1, auto_want_disabled: false },
			'Removed 4 episodes and 1 file'
		],
		[
			'want',
			{ episodes_affected: 0, files_deleted: 0, auto_want_disabled: false },
			'Nothing needed changing'
		]
	] as const)('%s', (action, r, msg) => {
		expect(bulkDone(action, r)).toBe(msg);
	});
});
