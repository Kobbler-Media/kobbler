import { describe, expect, it } from 'vitest';
import { isHttpError } from '@sveltejs/kit';
import { ApiError } from './client.js';
import { maybe, must } from './load.js';

describe('must', () => {
	it('passes data through', async () => {
		expect(await must(Promise.resolve(3))).toBe(3);
	});
	it.each([404, 500, 403])('turns ApiError %i into a kit error with that status', async (s) => {
		const e = await must(Promise.reject(new ApiError(s, 'boom'))).catch((x) => x);
		expect(isHttpError(e) && e.status).toBe(s);
	});
	it.each([
		[500, 'database error', 'Something went wrong. Try again.'],
		[403, 'You need contributor access', 'You need contributor access']
	])('shows ApiError %i text only when the user can act on it', async (s, msg, shown) => {
		const e = await must(Promise.reject(new ApiError(s, msg))).catch((x) => x);
		expect(isHttpError(e) && e.body.message).toBe(shown);
	});
	it('turns network failures into 503', async () => {
		const e = await must(Promise.reject(new TypeError('fetch failed'))).catch((x) => x);
		expect(isHttpError(e) && e.status).toBe(503);
	});
});

describe('maybe', () => {
	it('404 is undefined', async () => {
		expect(await maybe(Promise.reject(new ApiError(404, 'x')))).toBeUndefined();
	});
	it('other errors still throw', async () => {
		await expect(maybe(Promise.reject(new ApiError(500, 'x')))).rejects.toBeInstanceOf(ApiError);
	});
});
