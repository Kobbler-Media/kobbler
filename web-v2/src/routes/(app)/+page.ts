import { must } from '#lib/api/load.js';
import { home } from '#lib/home/feed.svelte.js';

export async function load() {
	await must(home.open());
}
