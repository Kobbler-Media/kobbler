import { describe, expect, it } from 'vitest';
import type { ChatIdentity, ChatPendingPairing, UserSummary } from '#lib/api/types.js';
import {
	addressHint,
	ceilingLabel,
	identityErrors,
	identityLabel,
	identityStatus,
	pairingTimeLeft,
	personLabel,
	transportName,
	userOptions
} from './identities.js';

const ident = (over: Partial<ChatIdentity>): ChatIdentity => ({
	id: 'i1',
	transport: 'discord',
	address: null,
	external_id: null,
	user_id: 'u1',
	user_email: 'a@x',
	user_role: 'admin',
	max_role: 'contributor',
	effective_role: 'contributor',
	enabled: true,
	status: 'active',
	created_at: '',
	...over
});

describe('identities', () => {
	it.each([
		[{ address: 'her@example.com', external_id: '1' }, 'her@example.com'],
		[{ external_id: '4612' }, '4612'],
		[{}, 'Unnamed address']
	])('labels %o as %s', (over, label) => expect(identityLabel(ident(over))).toBe(label));

	it.each([
		['disabled', 'Off', 'quiet'],
		['awaiting_first_message', 'Not used yet', 'want'],
		['active', 'Active', 'ok']
	] as const)('status %s', (status, label, tone) =>
		expect(identityStatus(ident({ status }))).toEqual({ label, tone })
	);

	it.each([
		['viewer', 'Viewer'],
		['admin', 'Admin'],
		['odd', 'odd']
	])('ceiling %s', (r, l) => expect(ceilingLabel(r)).toBe(l));

	it('names people by display name, then email, sorted', () => {
		const users: UserSummary[] = [
			{ id: '1', email: 'z@x', role: 'viewer', display_name: 'Ann', is_kids: false },
			{ id: '2', email: 'b@x', role: 'viewer', display_name: ' ', is_kids: false },
			{ id: '3', email: 'kid@x', role: 'viewer', is_kids: true }
		];
		expect(userOptions(users)).toEqual([
			{ value: '1', label: 'Ann' },
			{ value: '2', label: 'b@x' },
			{ value: '3', label: 'kid@x' }
		]);
		expect(personLabel({ email: 'e@x', display_name: null })).toBe('e@x');
	});

	it('asks for a numeric id on Discord and an email elsewhere', () => {
		expect(addressHint('discord').label).toBe('Discord user ID');
		expect(addressHint('google_chat').label).toBe('Chat address');
	});

	it('names transports, falling back to the id', () => {
		const t = [{ id: 'discord', display_name: 'Discord' }];
		expect(transportName('discord', t)).toBe('Discord');
		expect(transportName('slack', t)).toBe('slack');
	});

	it.each([
		[30 * 60000, '30 min left'],
		[10000, '1 min left'],
		[-1, null]
	])('pairing with %d ms left reads %s', (ms, out) => {
		const now = Date.parse('2026-12-17T10:00:00Z');
		const p = { expires_at: new Date(now + ms).toISOString() } as ChatPendingPairing;
		expect(pairingTimeLeft(p, now)).toBe(out);
	});

	const d = {
		transport: 'discord',
		userId: 'u',
		address: '461291837402193920',
		maxRole: 'viewer',
		enabled: true
	};
	it.each([
		['valid discord', d, false, {}],
		['no user', { ...d, userId: '' }, false, { userId: 'Pick the person this belongs to.' }],
		['no address on add', { ...d, address: '' }, false, { address: 'Enter their address.' }],
		['no address on edit', { ...d, address: '' }, true, {}],
		[
			'username for discord',
			{ ...d, address: 'danny#1' },
			false,
			{ address: 'A Discord user ID is a long number.' }
		],
		['email for google chat', { ...d, transport: 'google_chat', address: 'a@b.c' }, false, {}]
	])('%s', (_, draft, editing, errors) => expect(identityErrors(draft, editing)).toEqual(errors));
});
