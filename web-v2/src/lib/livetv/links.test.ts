import { describe, expect, it } from 'vitest';
import { isTunerChannel, parsePlayRequest } from '#lib/player/request.js';
import { playRecordingHref, watchChannelHref } from './links.js';

function parse(href: string) {
	const u = new URL(href, 'http://x');
	const [, , kind, id] = u.pathname.split('/').slice(-4);
	return parsePlayRequest(kind, id, u.searchParams);
}

describe('player links round-trip through parsePlayRequest', () => {
	it.each([
		[
			'tuner channel',
			watchChannelHref('tuner', 'c1'),
			{ kind: 'channel', source: 'livetv', streamId: null, catchup: null }
		],
		[
			'IPTV channel',
			watchChannelHref('iptv', 'c1'),
			{ kind: 'channel', source: 'iptv', streamId: null, catchup: null }
		],
		[
			'IPTV source',
			watchChannelHref('iptv', 'c1', { stream: 's9' }),
			{ kind: 'channel', source: 'iptv', streamId: 's9' }
		],
		[
			'IPTV catch-up',
			watchChannelHref('iptv', 'c1', { catchup: 'g4' }),
			{ kind: 'channel', source: 'iptv', catchup: 'g4' }
		],
		['tuner recording', playRecordingHref('tuner', 'r1'), { kind: 'recording', source: 'livetv' }],
		['IPTV recording', playRecordingHref('iptv', 'r1'), { kind: 'recording', source: 'iptv' }]
	])('%s', (_l, href, want) => {
		expect(parse(href)).toMatchObject(want);
	});

	it('only tuner channels open the tuner player', () => {
		expect(isTunerChannel(parse(watchChannelHref('tuner', 'c1'))!)).toBe(true);
		expect(isTunerChannel(parse(watchChannelHref('iptv', 'c1'))!)).toBe(false);
	});
});
