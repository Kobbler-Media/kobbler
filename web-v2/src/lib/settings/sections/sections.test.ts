import { describe, expect, it, vi } from 'vitest';

const livetv = vi.fn();
const iptv = vi.fn();
vi.mock('#lib/api/livetv.js', () => ({ getLivetvRecordings: livetv }));
vi.mock('#lib/api/iptv.js', () => ({ getIptvRecordings: iptv }));
const { toggled, warning } = await import('./sections.js');

describe('toggled', () => {
	it.each([
		[[], 'tv', false, ['tv']],
		[['books', 'movies'], 'tv', false, ['movies', 'tv', 'books']],
		[['tv', 'books'], 'tv', true, ['books']],
		[['tv'], 'tv', false, ['tv']]
	] as const)('%j with %s %s', (off, id, on, want) => {
		expect(toggled([...off], id, on)).toEqual(want);
	});
});

describe('warning', () => {
	it.each([
		['livetv', 0, null],
		['livetv', 1, '1 scheduled recording won'],
		['iptv', 3, '3 scheduled recordings won'],
		['books', 3, null]
	] as const)('%s with %i scheduled', async (id, count, want) => {
		livetv.mockResolvedValue({ items: [], total: count });
		iptv.mockResolvedValue(Array(count));
		const said = await warning(id, 'It');
		if (want) expect(said).toContain(want);
		else expect(said).toBeNull();
	});
});
