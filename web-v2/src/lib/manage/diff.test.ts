import { describe, expect, it } from 'vitest';
import { lineDiff, parseProxyFilter, prettyJson, upstreamCurl } from './diff.js';

const show = (a: string, b: string) => lineDiff(a, b).map((l) => l.op + l.text);

describe('lineDiff', () => {
	it.each([
		['a\nb\nc', 'a\nb\nc', [' a', ' b', ' c']],
		['a\nb\nc', 'a\nx\nc', [' a', '-b', '+x', ' c']],
		['', 'a', ['+a']],
		['a', '', ['-a']],
		['a\nb', 'b\nc', ['-a', ' b', '+c']]
	])('%j vs %j', (a, b, out) => expect(show(a, b)).toEqual(out));
});

describe('prettyJson', () => {
	it.each([
		['{"b":1,"a":{"d":2,"c":3}}', true, '{\n  "a": {\n    "c": 3,\n    "d": 2\n  },\n  "b": 1\n}'],
		['{"b":1,"a":2}', false, '{\n  "b": 1,\n  "a": 2\n}'],
		['not json', false, 'not json'],
		[null, false, '']
	])('%s', (input, sorted, out) => expect(prettyJson(input, sorted)).toBe(out));
});

describe('parseProxyFilter', () => {
	it.each([
		['GET error sync', { path: 'sync', method: 'GET', severity: 'error' }],
		['warn /v1/library', { path: '/v1/library', method: undefined, severity: 'warning' }],
		['', { path: undefined, method: undefined, severity: undefined }]
	])('%s', (t, out) => expect(parseProxyFilter(t)).toEqual(out));
});

describe('upstreamCurl', () => {
	it('swaps the host and quotes', () => {
		const c = upstreamCurl({
			upstream_url: 'https://storeapi.kobo.com/v1/x',
			request_method: 'POST',
			request_headers: { Host: 'proxy.local', 'X-A': "it's" },
			request_body: '{}'
		});
		expect(c).toBe(
			"curl -v -X POST \\\n  -H 'Host: storeapi.kobo.com' \\\n  -H 'X-A: it'\\''s' \\\n  -d '{}' \\\n  'https://storeapi.kobo.com/v1/x'"
		);
	});
	it('needs an upstream', () =>
		expect(
			upstreamCurl({
				upstream_url: null,
				request_method: 'GET',
				request_headers: null,
				request_body: null
			})
		).toBeNull());
});
