import { redirect } from '@sveltejs/kit';
import { legacyTarget, mayHaveMoved } from '#lib/shell/legacy.js';
import { auth } from '#lib/state/auth.svelte.js';

export const ssr = false;
export const prerender = false;

/** Nothing renders until the session is known, so ask now, beside the page's own requests and not after them. */
export async function load({ url, route, untrack }) {
	const session = auth.status === 'loading' ? auth.refresh() : null;
	// Old addresses move here because this load is heard first: the gates below would send a member
	// Home from an admin page before it could become their own. It asks again on a new route only,
	// so changing the query of a page does not reload everything under it.
	void route.id;
	const [path, search] = untrack(() => [url.pathname, url.search]);
	if (!mayHaveMoved(path, search)) return;
	await session;
	const to = auth.status === 'authed' ? legacyTarget(path, search, auth) : null;
	if (to) redirect(307, to);
}
