import { describe, expect, it } from 'vitest';
import type { PlaybackReport } from '#lib/api/types.js';
import {
	clientLabel,
	healthPill,
	reportHeadline,
	reportsFilename,
	reportsJson,
	statusTone,
	streamPath
} from './health.js';

const report = (id: string): PlaybackReport => ({
	id,
	client_kind: 'android',
	app_version: '1.2',
	device_label: 'Pixel',
	media_type: 'movie',
	media_id: 'm1',
	stream_url: null,
	session_id: null,
	detail: 'x',
	created_at: '2026-12-17T10:00:00Z'
});

describe('health helpers', () => {
	it.each([
		['healthy', 'Healthy', 'ok'],
		['unreachable', 'Unreachable', 'bad'],
		['disabled', 'Disabled', 'quiet'],
		['weird', 'Weird', 'quiet']
	])('healthPill %s', (s, label, tone) => expect(healthPill(s)).toEqual({ label, tone }));
	it.each([
		[
			'Playback failed\ncontext: x\n  java.io.IOException: reset\nmore',
			'java.io.IOException: reset'
		],
		['\nOnly line', 'Only line'],
		['', 'Playback failed']
	])('reportHeadline %j', (d, out) => expect(reportHeadline(d)).toBe(out));
	it.each([
		['/api/v1/admin/playback/sessions/x/stream.ts', 'Direct'],
		['/x/master.m3u8', 'HLS'],
		['/x/file.mp4', null],
		[null, null]
	])('streamPath %s', (u, out) => expect(streamPath(u)).toBe(out));
	it.each([
		[200, 'ok'],
		[404, 'want'],
		[502, 'bad'],
		[null, 'quiet']
	])('statusTone %s', (c, t) => expect(statusTone(c)).toBe(t));
	it('clientLabel', () =>
		expect([clientLabel('androidtv'), clientLabel(null), clientLabel('x')]).toEqual([
			'Android TV',
			'Unknown client',
			'x'
		]));
});

describe('playback report download', () => {
	it('serialises the reports as they came from the API', () => {
		const r = [report('a')];
		expect(JSON.parse(reportsJson(r))).toEqual(r);
	});

	it('names one report by id and many by day', () => {
		expect(reportsFilename([report('a')])).toBe('playback-report-a.json');
		expect(reportsFilename([report('a'), report('b')], new Date('2026-12-17T12:00:00Z'))).toBe(
			'playback-reports-2026-12-17.json'
		);
	});
});
