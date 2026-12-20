import { describe, expect, it } from 'vitest';
import { runEach } from './bulkRun.js';

const items = Array.from({ length: 9 }, (_, i) => ({ id: String(i) }));

describe('runEach', () => {
	it('runs every title, never more than a few at once', async () => {
		let now = 0;
		let most = 0;
		const r = await runEach(items, async () => {
			most = Math.max(most, ++now);
			await new Promise((ok) => setTimeout(ok, 1));
			now--;
		});
		expect(r).toEqual({ done: 9, failed: [] });
		expect(most).toBe(4);
	});
	it('carries on past a failure and says which', async () => {
		const r = await runEach(items, async (x) => {
			if (x.id === '3') throw new Error('busy');
		});
		expect(r.done).toBe(8);
		expect(r.failed.map((f) => f.id)).toEqual(['3']);
	});
	it('is fine with nothing to do', async () =>
		expect(await runEach([], async () => {})).toEqual({ done: 0, failed: [] }));
});
