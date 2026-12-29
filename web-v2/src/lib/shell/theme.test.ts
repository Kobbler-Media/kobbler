import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shownTheme, themeChoice, THEME_COLOR, THEME_KEY } from './theme.js';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** What app.html puts on the page before the app has loaded. */
function firstPaint(saved: string | null, light: boolean): string {
	const script = read('../../app.html').match(/<script>([\s\S]*?)<\/script>/)![1];
	const dataset: Record<string, string> = {};
	new Function('document', 'localStorage', 'matchMedia', script)(
		{ documentElement: { dataset } },
		{ getItem: (k: string) => (k === THEME_KEY ? saved : null) },
		() => ({ matches: light })
	);
	return dataset.theme;
}

describe('theme', () => {
	it.each([
		[null, true, 'dark', 'dark'],
		['nonsense', true, 'dark', 'dark'],
		['dark', true, 'dark', 'dark'],
		['light', false, 'light', 'light'],
		['auto', true, 'auto', 'light'],
		['auto', false, 'auto', 'dark']
	] as const)('saved %s on a device in light: %s', (saved, light, choice, shown) => {
		expect(themeChoice(saved)).toBe(choice);
		expect(shownTheme(choice, light)).toBe(shown);
		expect(firstPaint(saved, light)).toBe(shown);
	});

	it.each(['dark', 'light'] as const)('the browser bar is the %s page colour', (t) => {
		const css = read('../../../node_modules/@koblibs/ui/src/styles/tokens.css');
		const block = css.split(`[data-theme='${t}'] {`)[1];
		expect(block.match(/--bg: (#\w+);/)![1]).toBe(THEME_COLOR[t]);
	});
});
