import { expect, it } from 'vitest';
import { Latest } from './latest.js';

it('finishes the job in hand, then does only the last one asked for', async () => {
	const ran: string[] = [];
	let finish = () => {};
	const jobs = new Latest<string>((v) => {
		ran.push(v);
		return new Promise((r) => (finish = r));
	});
	const all = jobs.ask('a');
	void jobs.ask('b');
	void jobs.ask('c');
	expect(ran).toEqual(['a']);
	finish();
	await Promise.resolve();
	await Promise.resolve();
	expect(ran).toEqual(['a', 'c']);
	finish();
	await all;
});

it('goes on after a job that failed', async () => {
	const ran: string[] = [];
	const jobs = new Latest<string>(async (v) => {
		ran.push(v);
		if (v === 'bad') throw new Error('no');
	});
	await expect(jobs.ask('bad')).rejects.toThrow('no');
	await jobs.ask('good');
	expect(ran).toEqual(['bad', 'good']);
});
