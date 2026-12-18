import { describe, expect, it } from 'vitest';
import {
	parseProviderDraft,
	providerError,
	providerMeta,
	toProviderDraft,
	type Provider
} from './providers.js';

const now = Date.parse('2026-12-17T12:00:00Z');
const p: Provider = {
	id: 'p1',
	name: 'Main',
	url: 'http://iptv.example.com',
	username: 'me',
	preferred_format: 'm3u8',
	sync_interval_secs: 86400,
	enabled: true,
	account_info: { status: 'Active', max_connections: 2, nested: { a: 1 } },
	last_sync_at: '2026-12-17T09:00:00Z',
	last_sync_error: null,
	consecutive_sync_failures: 0,
	next_sync_retry_at: null,
	created_at: '2026-12-01T00:00:00Z',
	updated_at: '2026-12-01T00:00:00Z'
};

describe('providerMeta', () => {
	it.each([
		['enabled', p, false, ['Synced 3 hours ago', 'Syncs daily', 'HLS']],
		[
			'off, never synced',
			{ ...p, enabled: false, last_sync_at: null, preferred_format: 'ts' },
			false,
			['Off', 'Never synced', 'MPEG-TS']
		],
		[
			'hourly',
			{ ...p, sync_interval_secs: 3600 },
			false,
			['Synced 3 hours ago', 'Syncs hourly', 'HLS']
		],
		[
			'every 6 hours',
			{ ...p, sync_interval_secs: 6 * 3600 },
			false,
			['Synced 3 hours ago', 'Syncs every 6 hours', 'HLS']
		],
		[
			'every 2 days',
			{ ...p, sync_interval_secs: 48 * 3600 },
			false,
			['Synced 3 hours ago', 'Syncs every 2 days', 'HLS']
		],
		[
			'advanced adds address, user and flat account info',
			p,
			true,
			[
				'Synced 3 hours ago',
				'Syncs daily',
				'HLS',
				'http://iptv.example.com',
				'User me',
				'status Active',
				'max_connections 2'
			]
		]
	])('%s', (_, prov, adv, want) => expect(providerMeta(prov, adv, now)).toEqual(want));
});

describe('providerError', () => {
	it.each([
		['no error', p, ''],
		[
			'one failure',
			{ ...p, last_sync_error: 'HTTP 401.', consecutive_sync_failures: 1 },
			'Last sync failed: HTTP 401.'
		],
		[
			'repeated with retry',
			{
				...p,
				last_sync_error: 'timeout',
				consecutive_sync_failures: 3,
				next_sync_retry_at: '2026-12-17T14:00:00Z'
			},
			'Last sync failed: timeout. Failed 3 times in a row. Trying again in 2 hours.'
		],
		[
			'off sources do not promise a retry',
			{
				...p,
				enabled: false,
				last_sync_error: 'timeout',
				next_sync_retry_at: '2026-12-17T14:00:00Z'
			},
			'Last sync failed: timeout.'
		]
	])('%s', (_, prov, want) => expect(providerError(prov, now)).toBe(want));
});

describe('parseProviderDraft', () => {
	const ok = {
		...toProviderDraft(),
		name: ' New ',
		url: 'http://x.test:8080 ',
		username: 'u',
		password: 'pw'
	};
	it.each([
		[
			'adds',
			ok,
			false,
			{
				ok: true,
				input: {
					name: 'New',
					url: 'http://x.test:8080',
					username: 'u',
					password: 'pw',
					preferred_format: 'ts',
					sync_interval_secs: 86400
				}
			}
		],
		[
			'needs a name',
			{ ...ok, name: ' ' },
			false,
			{ ok: false, field: 'name', error: 'Give the source a name.' }
		],
		[
			'needs a full url',
			{ ...ok, url: 'x.test' },
			false,
			{
				ok: false,
				field: 'url',
				error: 'Enter the full server address, starting with http:// or https://.'
			}
		],
		[
			'needs a username',
			{ ...ok, username: '' },
			false,
			{ ok: false, field: 'username', error: 'Enter the username from your provider.' }
		],
		[
			'needs a password to add',
			{ ...ok, password: '' },
			false,
			{ ok: false, field: 'password', error: 'Enter the password from your provider.' }
		],
		[
			'hours in range',
			{ ...ok, hours: '0' },
			false,
			{ ok: false, field: 'hours', error: 'Use a whole number of hours from 1 to 168.' }
		],
		[
			'whole hours',
			{ ...ok, hours: '1.5' },
			false,
			{ ok: false, field: 'hours', error: 'Use a whole number of hours from 1 to 168.' }
		],
		[
			'edit keeps the password when empty and sends enabled',
			{ ...toProviderDraft(p), enabled: false },
			true,
			{
				ok: true,
				input: {
					name: 'Main',
					url: 'http://iptv.example.com',
					username: 'me',
					preferred_format: 'm3u8',
					sync_interval_secs: 86400,
					enabled: false
				}
			}
		]
	])('%s', (_, d, editing, want) => expect(parseProviderDraft(d, editing)).toEqual(want));
});
