import { expect, it } from 'vitest';
import { shell } from './shell.svelte.js';

it('keeps what the arriving page asked for when the leaving one lets go', () => {
	const home = shell.runArtUnderBar();
	const leaveMovies = shell.showBack({ label: 'Movies', href: '/movies' });
	const show = shell.runArtUnderBar();
	const leaveTv = shell.showBack({ label: 'TV', href: '/tv' });
	home();
	home();
	leaveMovies();
	expect([shell.overArt, shell.back?.label]).toEqual([true, 'TV']);
	show();
	leaveTv();
	expect([shell.overArt, shell.back]).toEqual([false, null]);
});
