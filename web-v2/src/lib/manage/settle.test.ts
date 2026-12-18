import { describe, expect, it } from 'vitest';
import { GENERIC_ERROR } from '@koblibs/ui';
import { ApiError } from '#lib/api/client.js';
import { settle } from './settle.js';

describe('settle', () => {
	it.each([
		[() => Promise.resolve(3), { ok: true, value: 3 }],
		[() => Promise.reject(new ApiError(403, 'not yours')), { ok: false, error: 'not yours' }],
		[
			() => Promise.reject(new ApiError(500, 'database error')),
			{ ok: false, error: GENERIC_ERROR }
		],
		[() => Promise.reject(new Error('down')), { ok: false, error: GENERIC_ERROR }],
		[() => Promise.reject('raw'), { ok: false, error: GENERIC_ERROR }]
	])('%#', async (p, out) => expect(await settle(p())).toEqual(out));
});
