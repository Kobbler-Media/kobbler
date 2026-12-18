import { describe, expect, it } from 'vitest';
import type { TranscriptBacklog } from '#lib/api/types.js';
import {
	backlogLine,
	formatHours,
	refreshAction,
	refreshErrorText,
	refreshJobLine
} from './transcripts.js';

const totals = (books: number, files: number, hours: number) => ({ books, files, hours });
const backlog = (outdated: number, missing: number): TranscriptBacklog => ({
	outdated: totals(outdated, outdated, outdated * 2),
	missing: totals(missing, missing, missing * 2),
	refresh_job: null
});

describe('formatHours', () => {
	it.each([
		[0, '0 hours'],
		[1, '1 hour'],
		[1.04, '1 hour'],
		[12.46, '12.5 hours'],
		[1234.5, '1,234.5 hours']
	])('%s -> %s', (h, want) => expect(formatHours(h)).toBe(want));
});

describe('backlogLine', () => {
	it.each([
		[totals(0, 0, 0), 'None'],
		[totals(1, 3, 1), '1 book, 1 hour of audio'],
		[totals(2400, 9000, 30.25), '2,400 books, 30.3 hours of audio']
	])('%o', (t, want) => expect(backlogLine(t)).toBe(want));
});

describe('refreshJobLine', () => {
	it.each([
		[{ id: 'j', status: 'pending', progress: null, result: null }, 'Waiting to start'],
		[{ id: 'j', status: 'running', progress: 40, result: null }, '40% done'],
		[
			{ id: 'j', status: 'running', progress: null, result: { batches: 2, remaining_hours: 12 } },
			'0% done, batch 2, 12 hours left'
		],
		[
			{ id: 'j', status: 'running', progress: 99, result: { remaining_hours: 0 } },
			'99% done, 0 hours left'
		]
	])('%o', (job, want) => expect(refreshJobLine(job)).toBe(want));
});

describe('refreshAction', () => {
	it.each([
		['off', backlog(3, 0), 'Re-transcribe outdated', true, /off/],
		['auto', backlog(0, 0), 'Transcribe missing', true, /up-to-date/],
		['auto', backlog(2, 5), 'Re-transcribe outdated', false, /batch/],
		['manual', backlog(0, 5), 'Transcribe missing', false, /batch/]
	])('%s %o', (mode, b, label, disabled, reason) => {
		const a = refreshAction(b, mode);
		expect(a.label).toBe(label);
		expect(a.disabled).toBe(disabled);
		expect(a.reason).toMatch(reason);
	});
});

describe('refreshErrorText', () => {
	it.each([
		[409, 'Already running', 'A transcript run is already going.'],
		[
			409,
			'Transcription is disabled (transcript_mode=off)',
			'Transcription is off. Turn it on above and save first.'
		],
		[500, 'failed to enqueue', 'failed to enqueue']
	])('%s %s', (status, msg, want) => expect(refreshErrorText(status, msg)).toBe(want));
});
