import { describe, expect, it } from 'vitest';
import type { IngestTokenSummary, SessionSummary, UserSummary } from '#lib/api/types.js';
import {
	clientLabel,
	draftFromUser,
	emptyDraft,
	errorField,
	expiryLabel,
	groupSessions,
	roleLabel,
	sessionMeta,
	sessionTitle,
	sortTokens,
	sortUsers,
	tokenMeta,
	tokenTitle,
	uploadAddress,
	userMeta,
	userPatch,
	validateDraft
} from './people.js';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const user = (o: Partial<UserSummary> = {}): UserSummary => ({
	id: 'u1',
	email: 'ann@x.io',
	role: 'viewer',
	display_name: null,
	timezone: null,
	is_kids: false,
	...o
});

describe('roleLabel', () => {
	it.each([
		['admin', 'Admin'],
		['contributor', 'Contributor'],
		['viewer', 'Viewer'],
		['owner', 'owner']
	])('%s', (r, want) => expect(roleLabel(r)).toBe(want));
});

describe('userMeta', () => {
	it.each([
		[user(), undefined, 'Viewer'],
		[user({ display_name: 'Ann', role: 'admin' }), 'u1', 'ann@x.io · Admin · You'],
		[user({ is_kids: true }), 'u9', 'Viewer · Kids profile']
	])('%#', (u, me, want) => expect(userMeta(u, me)).toBe(want));
});

describe('sortUsers', () => {
	it('puts you first, then by name', () => {
		const list = [
			user({ id: 'a', email: 'zed@x' }),
			user({ id: 'b', email: 'amy@x' }),
			user({ id: 'me', email: 'max@x' })
		];
		expect(sortUsers(list, 'me').map((u) => u.id)).toEqual(['me', 'b', 'a']);
	});
});

describe('validateDraft', () => {
	it.each([
		[{ email: '', password: 'longenough' }, 'add', { email: 'Enter an email address.' }],
		[
			{ email: 'nope', password: 'longenough' },
			'add',
			{ email: 'That does not look like an email address.' }
		],
		[{ email: 'a@b', password: 'short' }, 'add', { password: 'Use at least 8 characters.' }],
		[{ email: 'a@b', password: '' }, 'edit', {}],
		[{ email: ' a@b ', password: '12345678' }, 'add', {}]
	] as const)('%o %s', (d, mode, want) =>
		expect(validateDraft({ ...emptyDraft(), ...d }, mode)).toEqual(want)
	);
});

describe('userPatch', () => {
	const u = user({ display_name: 'Ann', timezone: 'Europe/London' });
	it.each([
		[{}, {}],
		[{ email: ' new@x.io ' }, { email: 'new@x.io' }],
		[{ display_name: '' }, { display_name: '' }],
		[{ role: 'admin' }, { role: 'admin' }],
		[
			{ is_kids: true, timezone: '' },
			{ is_kids: true, timezone: '' }
		],
		[{ password: 'ignored-here' }, {}]
	] as const)('%o', (change, want) =>
		expect(userPatch(u, { ...draftFromUser(u), ...change })).toEqual(want)
	);
});

describe('errorField', () => {
	it.each([
		[
			'password must be at least 8 characters',
			'password',
			'Password must be at least 8 characters.'
		],
		['email already in use', 'email', 'Email already in use.'],
		[
			'failed to create user',
			'email',
			'Could not add this person. Check that the email is not already in use.'
		],
		['cannot remove the last admin', 'role', 'Cannot remove the last admin.'],
		['invalid role', 'role', 'Invalid role.'],
		['unknown time zone "Mars/Base"', 'timezone', 'Unknown time zone "Mars/Base".'],
		['database error', 'form', 'Database error.']
	])('%s', (msg, field, message) => expect(errorField(msg)).toEqual({ field, message }));
});

const session = (o: Partial<SessionSummary> = {}): SessionSummary => ({
	id: 's1',
	user_id: 'u1',
	email: 'ann@x.io',
	display_name: null,
	device_name: null,
	client_kind: null,
	created_at: '2026-12-10T12:00:00Z',
	expires_at: '2027-03-01T12:00:00Z',
	last_used_at: null,
	created_by_email: null,
	is_current: false,
	...o
});

describe('sessions', () => {
	it.each([
		['android', 'Android'],
		['androidtv', 'Android TV'],
		[null, 'Unknown app'],
		['fridge', 'fridge']
	])('clientLabel %s', (k, want) => expect(clientLabel(k)).toBe(want));

	it.each([
		[session({ is_current: true, device_name: 'Chrome' }), 'This browser'],
		[session({ device_name: ' Shield ' }), 'Shield'],
		[session({ client_kind: 'androidtv' }), 'Android TV']
	])('sessionTitle %#', (s, want) => expect(sessionTitle(s)).toBe(want));

	it.each([
		['2026-12-17T11:00:00Z', 'Expired'],
		['2026-12-18T11:00:00Z', 'Expires tomorrow'],
		['2026-12-20T12:00:00Z', 'Expires in 3 days'],
		['2027-03-01T12:00:00Z', 'Expires 1 Mar 2027']
	])('expiryLabel %s', (iso, want) => expect(expiryLabel(iso, NOW)).toBe(want));

	it.each([
		[session(), 'Signed in 10 Dec 2026 · Expires 1 Mar 2027'],
		[
			session({
				device_name: 'Shield',
				client_kind: 'androidtv',
				last_used_at: '2026-12-17T10:00:00Z',
				created_by_email: 'admin@x'
			}),
			'Android TV · Used 2h ago · Expires 1 Mar 2027 · Set up by admin@x'
		]
	])('sessionMeta %#', (s, want) => expect(sessionMeta(s, NOW)).toBe(want));

	it('groups by person, yours first, current then most recent', () => {
		const groups = groupSessions(
			[
				session({
					id: 'b-old',
					user_id: 'b',
					email: 'bob@x',
					last_used_at: '2026-12-01T00:00:00Z'
				}),
				session({
					id: 'me-old',
					user_id: 'me',
					email: 'zz@x',
					last_used_at: '2026-12-02T00:00:00Z'
				}),
				session({
					id: 'b-new',
					user_id: 'b',
					email: 'bob@x',
					last_used_at: '2026-12-16T00:00:00Z'
				}),
				session({ id: 'me-cur', user_id: 'me', email: 'zz@x', is_current: true }),
				session({ id: 'a', user_id: 'a', email: 'amy@x', display_name: 'Amy' })
			],
			'me'
		);
		expect(groups.map((g) => [g.name, g.sessions.map((s) => s.id)])).toEqual([
			['zz@x', ['me-cur', 'me-old']],
			['Amy', ['a']],
			['bob@x', ['b-new', 'b-old']]
		]);
	});
});

const token = (o: Partial<IngestTokenSummary> = {}): IngestTokenSummary => ({
	id: 't',
	token: 'abc',
	name: 'Calibre',
	created_at: '2026-12-07T12:00:00Z',
	revoked: false,
	...o
});

describe('tokens', () => {
	it.each([
		[{ name: 'Calibre' }, 'Calibre'],
		[{ name: '' }, 'Unnamed token'],
		[{ name: null }, 'Unnamed token']
	])('tokenTitle %o', (t, want) => expect(tokenTitle(t)).toBe(want));

	it.each([
		[token(), 'Made 7 Dec 2026'],
		[token({ revoked: true }), 'Made 7 Dec 2026 · Revoked']
	])('tokenMeta %#', (t, want) => expect(tokenMeta(t)).toBe(want));

	it('lists live tokens first, newest first', () => {
		const list = [
			token({ id: 'old', created_at: '2026-01-01' }),
			token({ id: 'dead', revoked: true, created_at: '2026-12-01' }),
			token({ id: 'new', created_at: '2026-06-01' })
		];
		expect(sortTokens(list).map((t) => t.id)).toEqual(['new', 'old', 'dead']);
	});

	it.each([
		['https://k.example', 'https://k.example/api/v1/ingest/abc'],
		['http://localhost:5196/', 'http://localhost:5196/api/v1/ingest/abc']
	])('uploadAddress %s', (origin, want) => expect(uploadAddress(origin, 'abc')).toBe(want));
});
