import { describe, expect, it } from 'vitest';
import { isPhone, overButton, reach, usedLast } from './thumb.js';

const box = (left: number, top: number, width: number, height = 48) => ({
	left,
	top,
	right: left + width,
	bottom: top + height
});
const phone = { width: 844, height: 390 };

describe('overButton', () => {
	it('sits centred above the button and clear of the row', () => {
		const p = overButton(phone, box(500, 334, 48), 300, 44);
		expect(p).toEqual({ left: 374, bottom: 64, maxHeight: 318 });
	});
	it.each([
		['right', box(752, 334, 48), 404, 844 - 32 - 404],
		['left', box(44, 334, 48), 404, 44]
	])('stays inside the %s margin', (_side, button, width, left) => {
		expect(overButton(phone, button, width, 44).left).toBe(left);
	});
});

describe('reach', () => {
	const button = box(500, 334, 48);
	it('is nothing on the button itself', () => expect(reach(button, button)).toBe(0));
	it('is measured to 24px inside the target', () => {
		expect(reach(button, box(400, 278, 300))).toBe(56);
	});
	it('aims for the middle of anything smaller', () => {
		expect(reach(button, box(500, 200, 48, 40))).toBe(138);
	});
});

describe('usedLast', () => {
	const tracks = ['en', 'fr', 'de'].map((id) => ({ id }));
	it('puts the track in use next to the thumb', () => {
		expect(usedLast(tracks, 'en').map((t) => t.id)).toEqual(['fr', 'de', 'en']);
	});
	it('leaves the order alone when none is in use', () => {
		expect(usedLast(tracks, null)).toBe(tracks);
	});
});

it.each([
	[844, 390, true, true],
	[390, 844, true, true],
	[960, 600, true, true],
	[1440, 900, false, false],
	[760, 900, false, false],
	[1180, 820, true, false]
])('%i by %i, touch %s, is a phone: %s', (w, h, touch, want) => {
	expect(isPhone(w, h, touch)).toBe(want);
});
