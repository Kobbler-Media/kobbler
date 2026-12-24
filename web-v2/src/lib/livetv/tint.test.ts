import { expect, it } from 'vitest';
import { tintVars } from './tint.js';

it.each([
	[{ h: 225, s: 55 }, '--h:225;--s:38%'],
	[{ h: 100, s: 7 }, '--h:100;--s:7%'],
	[null, '--h:35;--s:8%']
])('%j', (tint, want) => expect(tintVars(tint)).toBe(want));
