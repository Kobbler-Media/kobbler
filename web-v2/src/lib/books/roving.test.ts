// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { nextIndex, roving } from './roving.js';

describe('nextIndex', () => {
	it.each<[string, number, number, 'vertical' | 'horizontal', number | null]>([
		['ArrowDown', 0, 3, 'vertical', 1],
		['ArrowDown', 2, 3, 'vertical', 0],
		['ArrowUp', 0, 3, 'vertical', 2],
		['ArrowRight', 1, 3, 'horizontal', 2],
		['ArrowDown', 1, 3, 'horizontal', null],
		['Home', 2, 3, 'vertical', 0],
		['End', 0, 3, 'vertical', 2],
		['a', 0, 3, 'vertical', null],
		['ArrowDown', 0, 0, 'vertical', null]
	])('%s from %i of %i (%s) -> %s', (k, i, n, o, out) => expect(nextIndex(k, i, n, o)).toBe(out));
});

describe('roving attachment', () => {
	it('keeps one tab stop and moves it with the arrows', () => {
		document.body.innerHTML =
			'<nav><button>a</button><button aria-current="true">b</button><button>c</button></nav>';
		const nav = document.querySelector('nav')!;
		const detach = roving({ selector: 'button' })(nav);
		const [b0, b1, b2] = [...nav.querySelectorAll('button')];
		expect([b0.tabIndex, b1.tabIndex, b2.tabIndex]).toEqual([-1, 0, -1]);
		b1.focus();
		b1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
		expect(document.activeElement).toBe(b2);
		expect([b0.tabIndex, b1.tabIndex, b2.tabIndex]).toEqual([-1, -1, 0]);
		detach();
	});
});
