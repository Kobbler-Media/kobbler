import { describe, expect, it } from 'vitest';
import {
	breakProblem,
	formatPosition,
	fromIptvRecording,
	fromTunerRecording,
	parsePosition,
	splitRecordings,
	type RecRow
} from './recordings.js';

const tuner = (over: Record<string, unknown> = {}) =>
	({
		id: 't1',
		title: 'Scrubs',
		episode_number: 'S1E4',
		episode_title: 'My Old Lady',
		channel_name: 'ABC',
		scheduled_start: '2026-12-15T10:00:00Z',
		scheduled_end: '2026-12-15T10:30:00Z',
		actual_start: null,
		status: 'completed',
		is_in_progress: false,
		playable_from_start: true,
		image_url: 'i.jpg',
		size_bytes: 10,
		duration_seconds: 1800,
		error: null,
		ad_breaks: [{}, {}],
		series_rule_id: 'rule',
		...over
	}) as never;

describe('fromTunerRecording', () => {
	it.each([
		['completed', {}, 'completed', true],
		['in progress and playable', { status: 'recording', is_in_progress: true }, 'recording', true],
		[
			'in progress, still buffering',
			{ status: 'recording', is_in_progress: true, playable_from_start: false },
			'recording',
			false
		],
		['failed', { status: 'failed', error: 'busy' }, 'failed', false],
		['scheduled', { status: 'scheduled' }, 'scheduled', false],
		['unknown status reads as failed', { status: 'weird' }, 'failed', false]
	])('%s', (_, over, status, playable) => {
		const r = fromTunerRecording(tuner(over));
		expect(r.status).toBe(status);
		expect(r.playable).toBe(playable);
	});

	it('keeps episode, art and ad breaks', () => {
		expect(fromTunerRecording(tuner())).toMatchObject({
			key: 'tuner:t1',
			subtitle: 'S1E4 · My Old Lady',
			image: 'i.jpg',
			adBreaks: 2,
			ruleId: 'rule',
			source: 'tuner'
		});
	});
});

describe('fromIptvRecording', () => {
	const base = {
		id: 'i1',
		channel_id: 'c',
		title: 'F1',
		status: 'completed',
		start_time: '2026-12-15T10:00:00Z',
		end_time: '2026-12-15T11:00:00Z',
		file_path: '/r/f1.ts',
		file_size_bytes: 5,
		error_message: null,
		duration_seconds: 3600
	} as never;
	it('names the channel and is playable once a file exists', () => {
		const r = fromIptvRecording(base, (id) => (id === 'c' ? 'Sky Sports' : '?'));
		expect(r).toMatchObject({
			key: 'iptv:i1',
			channel: 'Sky Sports',
			playable: true,
			adBreaks: null
		});
	});
	it('is not playable without a file', () => {
		expect(
			fromIptvRecording({ ...(base as object), file_path: null } as never, () => '').playable
		).toBe(false);
	});
});

describe('splitRecordings', () => {
	const row = (id: string, status: RecRow['status'], start: number) =>
		({ id, status, start }) as RecRow;
	it('sorts each bucket and drops cancelled', () => {
		const s = splitRecordings([
			row('a', 'completed', 1),
			row('b', 'completed', 3),
			row('c', 'scheduled', 9),
			row('d', 'scheduled', 5),
			row('e', 'recording', 2),
			row('f', 'cancelled', 4),
			row('g', 'failed', 2)
		]);
		expect(s.live.map((r) => r.id)).toEqual(['e']);
		expect(s.done.map((r) => r.id)).toEqual(['b', 'g', 'a']);
		expect(s.scheduled.map((r) => r.id)).toEqual(['d', 'c']);
	});
});

describe('positions', () => {
	it.each([
		[0, '00:00'],
		[75, '01:15'],
		[3725, '1:02:05']
	])('formats %s', (s, want) => expect(formatPosition(s)).toBe(want));
	it.each([
		['45', 45],
		['1:15', 75],
		['1:02:05', 3725],
		[' 2:00 ', 120],
		['', null],
		['1:xx', null],
		['1:2:3:4', null]
	])('parses %j', (t, want) => expect(parsePosition(t)).toBe(want));
	it.each([
		[60, 120, 1800, null],
		[null, 120, 1800, 'Use minutes and seconds, like 12:30.'],
		[120, 60, 1800, 'The end has to be after the start.'],
		[60, 1900, 1800, 'That runs past the end of the recording.'],
		[60, 1900, null, null]
	])('break %s-%s in %s', (s, e, len, want) => expect(breakProblem(s, e, len)).toBe(want));
});
