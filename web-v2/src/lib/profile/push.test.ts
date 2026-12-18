import { describe, expect, it } from 'vitest';
import { keyB64Url, pushNotice, vapidKey } from './push.js';

describe('pushNotice', () => {
	const toApp = (p: string) => '/v2' + p;
	it.each([
		[
			{ title: 'Dune arrived', message: 'In your library now', url: '/movies/1' },
			{ title: 'Dune arrived', body: 'In your library now', open: '/v2/movies/1' }
		],
		[
			{ title: '', body: 'Fallback body', url: 'https://elsewhere' },
			{ title: 'kobbler', body: 'Fallback body', open: '/v2/notifications' }
		],
		['not json', { title: 'kobbler', body: '', open: '/v2/notifications' }],
		[null, { title: 'kobbler', body: '', open: '/v2/notifications' }]
	])('%o', (data, want) => expect(pushNotice(data, toApp, '/v2/notifications')).toEqual(want));
});

describe('VAPID key round trip', () => {
	it.each([
		'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
		'AQID',
		'AQIDBA'
	])('%s', (k) => {
		expect(keyB64Url(vapidKey(k).buffer)).toBe(k);
	});
});
