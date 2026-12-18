import { error } from '@sveltejs/kit';
import { ApiError } from './client.js';

/** For +page.ts loads: API failures become SvelteKit errors so the root error
 *  page renders them, instead of a page drawing half-empty. */
export async function must<T>(p: Promise<T>): Promise<T> {
	try {
		return await p;
	} catch (e) {
		if (e instanceof ApiError) error(e.status === 401 ? 401 : e.status, e.message);
		error(503, "Can't reach the kobbler server.");
	}
}

/** Optional data: a 404 means "none", anything else still fails the page. */
export async function maybe<T>(p: Promise<T>): Promise<T | undefined> {
	try {
		return await p;
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) return undefined;
		throw e;
	}
}
