import { afterEach, describe, expect, it, vi } from 'vitest';
import { setUnauthorizedHandler } from './config.js';
import { changeMyPassword } from './users.js';

afterEach(() => {
	vi.unstubAllGlobals();
	setUnauthorizedHandler(null);
});

describe('changeMyPassword', () => {
	// The endpoint answers 401 for a wrong current password; that must read as
	// a form error, not as the session having ended.
	it.each([
		[401, 'current password is incorrect'],
		[400, 'password must be at least 8 characters']
	])('%i shows the server message and keeps the session', async (status, text) => {
		const signedOut = vi.fn();
		setUnauthorizedHandler(signedOut);
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(text, { status }))
		);
		await expect(changeMyPassword('old', 'newpassword')).rejects.toThrow(text);
		expect(signedOut).not.toHaveBeenCalled();
	});

	it('sends both passwords with PUT', async () => {
		const f = vi.fn(async () => new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', f);
		await changeMyPassword('old', 'newpassword');
		expect(f).toHaveBeenCalledWith(
			'/api/v1/admin/me/password',
			expect.objectContaining({
				method: 'PUT',
				body: JSON.stringify({ current_password: 'old', new_password: 'newpassword' })
			})
		);
	});
});
