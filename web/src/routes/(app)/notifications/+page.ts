import { redirect } from '@sveltejs/kit';
import { link } from '#lib/shell/link.js';

/** Notifications are a panel over any page; this address keeps old links to them working. */
export function load() {
	redirect(307, link('/', { notifications: 1 }));
}
