import { describe, expect, it } from 'vitest';
import type { JobEvent } from '#lib/api/types.js';
import { bookJobOutcome, bookJobProgress } from './jobs.js';

const ev = (
	job_type: string,
	status: string,
	entity_id = 'b1',
	error: string | null = null,
	progress: number | null = null
) => ({ job_type, status, entity_type: 'book', entity_id, error, progress }) as unknown as JobEvent;

describe('bookJobOutcome', () => {
	it.each([
		[
			ev('audiobook_probe', 'completed'),
			{ kind: 'probe', ok: true, message: 'Reading the files: done' }
		],
		[
			ev('chapter_redetect', 'failed', 'b1', 'no audio'),
			{ kind: 'silence', ok: false, message: 'no audio' }
		],
		[
			ev('chapter_detect', 'failed'),
			{ kind: 'text', ok: false, message: 'Finding chapters in the text failed' }
		],
		[ev('audiobook_transcribe', 'running'), null],
		[ev('audiobook_probe', 'completed', 'other'), null],
		[ev('movie_scan', 'completed'), null]
	])('%j', (e, want) => expect(bookJobOutcome(e, 'b1')).toEqual(want));
});

describe('bookJobProgress', () => {
	it.each([
		[ev('audiobook_transcribe', 'running', 'b1', null, 40), { kind: 'transcribe', percent: 40 }],
		[ev('audiobook_transcribe', 'running'), { kind: 'transcribe', percent: null }],
		[ev('audiobook_transcribe', 'pending'), { kind: 'transcribe', percent: null }],
		[ev('audiobook_transcribe', 'completed', 'b1', null, 100), null],
		[ev('audiobook_transcribe', 'running', 'other', null, 40), null],
		[ev('movie_scan', 'running', 'b1', null, 40), null]
	])('%j', (e, want) => expect(bookJobProgress(e, 'b1')).toEqual(want));
});
