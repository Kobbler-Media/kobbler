import { auth } from '#lib/state/auth.svelte.js';
import { status } from '#lib/state/status.svelte.js';

/** Whether a title without a file can play from the debrid service, through kobload. */
export function canStream(): boolean {
	return !auth.isKids && !!status.stats?.kobload_configured;
}

/** False while a cold page has yet to hear, when it can't say what is best to do with a title. */
export function streamingKnown(): boolean {
	return auth.isKids || status.statsAsked;
}
