import { auth } from '#lib/state/auth.svelte.js';
import { status } from '#lib/state/status.svelte.js';

/** Whether a title without a file can play from the debrid service, through kobload. */
export function canStream(): boolean {
	return !auth.isKids && !!status.stats?.kobload_configured;
}
