import { describe, expect, it } from 'vitest';
import { settle } from './settle.js';

describe('settle', () => {
	it.each([
		[() => Promise.resolve(3), { ok: true, value: 3 }],
		[() => Promise.reject(new Error('down')), { ok: false, error: 'down' }],
		[() => Promise.reject('raw'), { ok: false, error: 'raw' }]
	])('%#', async (p, out) => expect(await settle(p())).toEqual(out));
});
