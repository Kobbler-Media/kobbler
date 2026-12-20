import { auth } from '#lib/state/auth.svelte.js';

export const ssr = false;
export const prerender = false;

/** Nothing renders until the session is known, so ask now, beside the page's own requests and not after them. */
export function load() {
	if (auth.status === 'loading') void auth.refresh();
}
