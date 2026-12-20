import { describe, expect, it } from 'vitest';
import type { ChatNotificationPrefs, DeviceSummary, SessionSummary } from '#lib/api/types.js';
import {
	factsLine,
	alertsLine,
	readersLine,
	sessionsLine,
	sortSessions,
	trackersLine
} from './summary.js';

const session = (id: string, over: Partial<SessionSummary> = {}) =>
	({
		id,
		created_at: '2026-12-01T00:00:00Z',
		last_used_at: null,
		is_current: false,
		...over
	}) as SessionSummary;
const reader = (name: string) => ({ name, device_type: 'kobo' }) as DeviceSummary;

describe('profile summaries', () => {
	it.each([
		[sessionsLine([session('a')]), '1 device'],
		[sessionsLine([]), 'No devices'],
		[readersLine([]), 'None yet'],
		[readersLine([reader('Clara'), reader('Libra')]), 'Clara and Libra'],
		[
			trackersLine([{ provider_type: 'hardcover', enabled: true, has_api_key: false }]),
			'Not connected'
		],
		[trackersLine([{ provider_type: 'hardcover', enabled: true, has_api_key: true }]), 'Hardcover'],
		[
			alertsLine({ quiet_from: '22:00', quiet_to: '07:00' } as ChatNotificationPrefs),
			'Quiet from 22:00 to 07:00'
		],
		[alertsLine({ quiet_from: null, quiet_to: null } as ChatNotificationPrefs), 'Any time of day']
	])('%s', (got, want) => expect(got).toBe(want));
});

describe('sortSessions', () => {
	it('puts this browser first, then the last used', () => {
		const s = [
			session('old'),
			session('recent', { last_used_at: '2026-12-19T00:00:00Z' }),
			session('here', { is_current: true })
		];
		expect(sortSessions(s).map((x) => x.id)).toEqual(['here', 'recent', 'old']);
	});

	it.each([
		[0, 'Nothing yet'],
		[1, '1 thing'],
		[3, '3 things']
	])('%i remembered facts read as %s', (n, line) => expect(factsLine(n)).toBe(line));
});
