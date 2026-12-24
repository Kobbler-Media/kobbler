import { expect, it, vi } from 'vitest';
import type { StreamOption } from '#lib/api/stream.js';
import { Marks } from './marks.svelte.js';
import { optionKey } from './walk.js';

const option = (id: string) =>
	({ id, release_key: id, debrid_provider_id: 'rd', files: [{ id: 1 }] }) as StreamOption;
const [a, b] = [option('a'), option('b')];

it('reports nothing until the panel closes, then everything at once', () => {
	const report = vi.fn();
	const marks = new Marks(report);
	marks.toggle(a);
	marks.toggle(b);
	expect(marks.has(optionKey(a))).toBe(true);
	expect(report).not.toHaveBeenCalled();
	marks.close();
	expect(report).toHaveBeenCalledExactlyOnceWith([a, b]);
	marks.close();
	expect(report).toHaveBeenCalledOnce();
});

it('forgets a mark that was taken back', () => {
	const report = vi.fn();
	const marks = new Marks(report);
	marks.toggle(a);
	marks.toggle(a);
	expect(marks.size).toBe(0);
	marks.close();
	expect(report).not.toHaveBeenCalled();
});
