import { describe, expect, it } from 'vitest';
import {
	forLibrary,
	isLiveKind,
	openPlan,
	parsePlayRequest,
	requestAt,
	resumeHref,
	startPosition,
	type PlayRequest
} from './request.js';

const caps = { video_codecs: ['h264'], audio_codecs: ['aac'], containers: ['mp4'] };
const req = (kind: string, id: string, qs = '') =>
	parsePlayRequest(kind, id, new URLSearchParams(qs)) as PlayRequest;

describe('parsePlayRequest', () => {
	it('rejects unknown kinds', () => {
		expect(parsePlayRequest('book', 'b1', new URLSearchParams())).toBeNull();
	});

	it.each([
		['movie', '', { from: null, fileId: null, extra: null }],
		['movie', 'from=0', { from: 0, fileId: null, extra: null }],
		['movie', 'from=95.5', { from: 95.5, fileId: null, extra: null }],
		['movie', 'from=abc', { from: null, fileId: null, extra: null }],
		['episode', 'file=f9', { from: null, fileId: 'f9', extra: null }]
	])('%s ?%s', (kind, qs, want) => {
		expect(req(kind, 'm1', qs)).toMatchObject({ kind, id: 'm1', ...want });
	});

	it('a movie with ?extra becomes an extra that always starts at 0', () => {
		expect(req('movie', 'm1', 'extra=file7&playlist=3')).toMatchObject({
			kind: 'extra',
			from: 0,
			extra: { fileId: 'file7', playlist: 3 }
		});
	});
});

describe('requestAt', () => {
	it.each([
		['/play/movie/m1?debrid=1&from=0', req('movie', 'm1', 'debrid=1&from=0')],
		['/base/play/episode/13%2F99?discover=tmdb', req('episode', '13/99', 'discover=tmdb')],
		['/movies/m1', null]
	])('%s', (href, want) => {
		expect(requestAt(href)).toEqual(want);
	});
});

describe('resumeHref: once playing, a reload resumes instead of reopening at ?from', () => {
	it.each([
		['http://h/play/movie/m1?from=0', 'http://h/play/movie/m1'],
		['http://h/play/episode/e1?from=300&debrid=1', 'http://h/play/episode/e1?debrid=1'],
		['http://h/play/movie/m1', null],
		['http://h/play/movie/m1?debrid=1', null]
	])('%s', (href, want) => {
		expect(resumeHref(href)).toBe(want);
	});
});

describe('debrid streams', () => {
	it.each([
		['movie', '', null],
		['movie', 'debrid=1', { discover: null, season: null, episode: null }],
		['episode', 'debrid=1', { discover: null, season: null, episode: null }],
		['movie', 'discover=tmdb', { discover: 'tmdb', season: null, episode: null }],
		['episode', 'discover=tmdb&season=2&episode=5', { discover: 'tmdb', season: 2, episode: 5 }],
		['event', 'debrid=1', { discover: null, season: null, episode: null }],
		['channel', 'debrid=1', null],
		['movie', 'extra=f1&debrid=1', null]
	])('%s ?%s', (kind, qs, want) => {
		expect(req(kind, 'x1', qs).debrid).toEqual(want);
	});
});

describe('a plain link to a title with no file streams it', () => {
	const stream = { discover: null, season: null, episode: null };
	it.each([
		['movie', '', false, stream],
		['episode', 'from=0', false, stream],
		['movie', '', true, null],
		['movie', 'file=f1', false, null],
		['event', '', false, stream],
		['event', '', true, null],
		['recording', '', false, null],
		['movie', 'extra=f1', false, null]
	])('%s ?%s, has a file: %s', (kind, qs, hasFile, want) => {
		expect(forLibrary(req(kind, 'x1', qs), hasFile).debrid).toEqual(want);
	});
});

describe('isLiveKind', () => {
	it.each([
		['channel', 'source=iptv', true],
		['channel', 'catchup=g7', false],
		['movie', 'catchup=g7', false]
	])('%s ?%s', (kind, qs, want) => {
		expect(isLiveKind(req(kind, 'c1', qs))).toBe(want);
	});
});

describe('startPosition', () => {
	const saved = (position: number | null, watched = false) => ({ position, watched });
	it.each([
		['resumes the saved position', req('movie', 'm1'), saved(1300), 1300],
		['?from=0 starts over', req('movie', 'm1', 'from=0'), saved(1300), 0],
		['an explicit ?from wins', req('episode', 'e1', 'from=42'), saved(1300), 42],
		['a watched title starts over', req('movie', 'm1'), saved(1300, true), 0],
		['a few seconds in is the start', req('movie', 'm1'), saved(4), 0],
		['nothing saved', req('episode', 'e1'), null, 0],
		['extras never resume', req('extra', 'm1', 'extra=f1&playlist=2'), saved(500), 0],
		['channels never resume', req('channel', 'c1'), saved(500), 0]
	])('%s', (_l, r, s, want) => {
		expect(startPosition(r, s)).toBe(want);
	});
});

describe('openPlan', () => {
	it('honours the picked file rather than letting the server choose', () => {
		expect(openPlan(req('movie', 'm1', 'file=f2'), 0, caps)).toEqual({
			api: 'playback',
			params: { media_type: 'movie', file_id: 'f2', capabilities: caps, start_time: undefined }
		});
	});

	it('opens by media id when no file was picked, starting the transcode at the resume point', () => {
		expect(openPlan(req('movie', 'm1'), 1300, caps)).toEqual({
			api: 'playback',
			params: { media_type: 'movie', media_id: 'm1', capabilities: caps, start_time: 1300 }
		});
	});

	it('sports events are episodes', () => {
		expect(openPlan(req('event', 'ev1'), 0, caps)).toMatchObject({
			params: { media_type: 'episode', media_id: 'ev1' }
		});
	});

	it('extras send their disc playlist', () => {
		expect(openPlan(req('movie', 'm1', 'extra=f1&playlist=4'), 0, caps)).toEqual({
			api: 'playback',
			params: { media_type: 'movie', file_id: 'f1', disc_playlist: 4, capabilities: caps }
		});
	});

	it.each([
		['recording', '', { api: 'livetv-recording', recordingId: 'r1' }],
		[
			'recording',
			'source=iptv',
			{ api: 'playback', params: { media_type: 'recording', file_id: 'r1', capabilities: caps } }
		],
		['channel', 'source=iptv', { api: 'iptv', channelId: 'r1', sourceId: undefined }],
		['channel', 'source=iptv&stream=s2', { api: 'iptv', channelId: 'r1', sourceId: 's2' }],
		[
			'channel',
			'source=iptv&catchup=g7',
			{ api: 'iptv-catchup', channelId: 'r1', epgId: 'g7', sourceId: undefined }
		],
		[
			'channel',
			'source=iptv&catchup=g7&stream=s2',
			{ api: 'iptv-catchup', channelId: 'r1', epgId: 'g7', sourceId: 's2' }
		]
	])('%s ?%s', (kind, qs, want) => {
		expect(openPlan(req(kind, 'r1', qs), 0, caps)).toEqual(want);
	});
});
