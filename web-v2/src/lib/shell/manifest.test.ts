import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_COLOR } from './theme.js';

const asset = (path: string) => readFileSync(new URL('../../../static' + path, import.meta.url));
const manifest = JSON.parse(asset('/manifest.json').toString());

const pngSize = (b: Buffer) => `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;

describe('manifest', () => {
	it('opens the whole site as an app, in its colours', () => {
		expect(manifest).toMatchObject({
			id: '/',
			start_url: '/',
			scope: '/',
			display: 'standalone',
			background_color: THEME_COLOR.dark,
			theme_color: THEME_COLOR.dark
		});
	});

	it.each(['any', 'maskable'])('has both sizes for %s', (purpose) => {
		const icons = manifest.icons.filter((i: { purpose: string }) => i.purpose === purpose);
		expect(icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512']);
		for (const i of icons) expect(pngSize(asset(i.src))).toBe(i.sizes);
	});

	it('has an icon for the iOS home screen', () => {
		expect(pngSize(asset('/apple-touch-icon.png'))).toBe('180x180');
	});
});
