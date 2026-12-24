import type { LivetvTint } from '#lib/api/types.js';

const PLAIN: LivetvTint = { h: 35, s: 8 };

/** The colour of a card's art as CSS variables; how light it is drawn is the theme's choice
 *  (the `--tint-*` lightnesses in LiveColours.svelte). Art can be far more vivid than a card may be. */
export function tintVars(tint: LivetvTint | null, most = 38): string {
	const { h, s } = tint ?? PLAIN;
	return `--h:${h};--s:${Math.min(s, most)}%`;
}
