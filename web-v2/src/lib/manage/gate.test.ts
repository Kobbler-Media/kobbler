import { describe, expect, it, vi } from 'vitest';
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
const { verdict } = await import('./gate.js');

const me = (role: string, is_kids = false) => ({
	user_id: 'u',
	email: 'a@b',
	role,
	display_name: null,
	timezone: null,
	avatar_url: null,
	has_pin: false,
	is_kids,
	cast_receiver_app_id: null,
	menu: [],
	menu_ordered: false
});

describe('verdict', () => {
	it.each([
		['authed', me('admin'), 'manage', 'ok'],
		['authed', me('contributor'), 'manage', 'ok'],
		['authed', me('viewer'), 'manage', 'home'],
		['authed', me('admin', true), 'manage', 'home'],
		['authed', me('contributor'), 'admin', 'home'],
		['authed', me('admin'), 'admin', 'ok'],
		['authed', me('viewer'), 'member', 'ok'],
		['authed', me('viewer', true), 'member', 'home'],
		['authed', me('viewer', true), 'anyone', 'ok'],
		['anon', null, 'anyone', 'login'],
		['anon', null, 'member', 'login'],
		['authed', null, 'manage', 'login'],
		['unreachable', null, 'manage', 'unreachable']
	] as const)('%s %o needs %s -> %s', (status, m, need, out) => {
		expect(verdict(status, m, need)).toBe(out);
	});
});
