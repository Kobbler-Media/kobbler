import { link } from './link.js';

/** The worker only shows push notifications, so the app is whole without it: browsers refuse it on
 *  plain http, in private windows and behind a proxy that answers with a page. */
export function registerWorker() {
	if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
	navigator.serviceWorker
		.register(link('/') + 'service-worker.js', { type: 'module' })
		.catch((e) => console.info('Push notifications are unavailable here:', e));
}
