import { describe, expect, it } from 'vitest';
import { pageTitle } from './titles.js';

describe('pageTitle', () => {
	it.each([
		['/movies', 'Movies'],
		['/livetv/iptv', 'IPTV'],
		['/livetv/channels', 'Antenna channels'],
		['/settings', 'Settings'],
		['/', ''],
		['/movies/[id]', '']
	])('%s is "%s"', (path, title) => expect(pageTitle(path)).toBe(title));
});
