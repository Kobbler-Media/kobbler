import { describe, expect, it } from 'vitest';
import {
	bookCss,
	DEFAULT_SETTINGS,
	loadSettings,
	normalize,
	PAPER,
	saveSettings
} from './settings.js';

const store = (init: Record<string, string> = {}) => {
	const m = new Map(Object.entries(init));
	return {
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		m
	};
};

describe('normalize', () => {
	it.each([
		[{}, DEFAULT_SETTINGS],
		[
			{ size: 500, leading: 0.5 },
			{ ...DEFAULT_SETTINGS, size: 200, leading: 1.2 }
		],
		[{ theme: 'neon', family: 'comic', width: 'huge' }, DEFAULT_SETTINGS],
		[
			{ theme: 'sepia', family: 'sans', width: 'wide', size: 120, leading: 1.8 },
			{ theme: 'sepia', family: 'sans', width: 'wide', size: 120, leading: 1.8 }
		],
		[null, DEFAULT_SETTINGS]
	])('%j', (raw, out) => expect(normalize(raw)).toEqual(out));
});

describe('loadSettings', () => {
	it('follows the app theme when nothing is saved', () => {
		expect(loadSettings(store(), 'light').theme).toBe('light');
	});
	it("honours v1's saved theme", () => {
		expect(loadSettings(store({ 'kobbler-reader-theme': 'sepia' }), 'dark').theme).toBe('sepia');
	});
	it('round-trips saved settings', () => {
		const s = store();
		saveSettings(s, { ...DEFAULT_SETTINGS, size: 130, theme: 'light' });
		expect(loadSettings(s, 'dark')).toEqual({ ...DEFAULT_SETTINGS, size: 130, theme: 'light' });
	});
	it('survives corrupt storage', () => {
		expect(loadSettings(store({ 'kobbler-reader-settings': '{nope' }), 'dark')).toEqual(
			DEFAULT_SETTINGS
		);
	});
});

describe('bookCss', () => {
	it('paints the page and scales the text', () => {
		const css = bookCss({ ...DEFAULT_SETTINGS, theme: 'sepia', size: 120 });
		expect(css).toContain(`background: ${PAPER.sepia.bg} !important`);
		expect(css).toContain('zoom: 1.2');
	});
	it("keeps the publisher's font unless one is chosen", () => {
		expect(bookCss(DEFAULT_SETTINGS)).not.toContain('font-family');
		expect(bookCss({ ...DEFAULT_SETTINGS, family: 'serif' })).toContain('font-family: Georgia');
	});
});
