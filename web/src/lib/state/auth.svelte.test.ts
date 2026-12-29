import { afterEach, describe, expect, it, vi } from 'vitest';

const refreshSession = vi.fn(async () => ({ expires_at: '' }));
vi.mock('#lib/api/auth.js', () => ({ refreshSession }));

const { auth } = await import('./auth.svelte.js');

const me = { id: 'u', email: 'a@b', role: 'admin', is_kids: false };
const answer = (status: number) =>
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(status === 200 ? JSON.stringify(me) : '', { status }))
	);

describe('auth.refresh', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		refreshSession.mockClear();
	});

	it('does not renew when signed out', async () => {
		auth.markSignedOut();
		answer(401);
		await auth.refresh();
		expect(refreshSession).not.toHaveBeenCalled();
	});

	// Sessions have a fixed expiry; only this renewal slides it, so a browser in use is never signed out.
	it('renews the session once per page load after /me succeeds', async () => {
		answer(200);
		await auth.refresh();
		await auth.refresh();
		expect(refreshSession).toHaveBeenCalledTimes(1);
		expect(refreshSession.mock.calls[0]).toEqual([expect.any(String), 'web']);
	});
});
