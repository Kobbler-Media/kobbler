import { self } from '$app/service-worker';
import { appLink } from '#lib/media/links.js';
import { link } from '#lib/shell/link.js';
import { pushNotice } from '#lib/profile/push.js';

// Only here for web push: no fetch handler, so every request goes to the network as before.

self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (event) =>
	// The worker this one replaces in older installs kept every file it fetched.
	event.waitUntil(Promise.all([caches.delete('kobbler-v1'), self.clients.claim()]))
);

self.addEventListener('push', (event) => {
	let data: unknown;
	try {
		data = event.data?.json();
	} catch {
		data = null;
	}
	const n = pushNotice(data, appLink, link('/', { notifications: 1 }));
	const icon = link('/') + 'favicon.png';
	event.waitUntil(
		self.registration.showNotification(n.title, {
			body: n.body,
			icon,
			badge: icon,
			data: { open: n.open }
		})
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const open: string = event.notification.data?.open ?? link('/');
	event.waitUntil(
		(async () => {
			const home = link('/');
			const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const tab = tabs.find((c) => new URL(c.url).pathname.startsWith(home));
			if (tab) {
				await tab.focus();
				await tab.navigate(open).catch(() => null);
			} else await self.clients.openWindow(open);
		})()
	);
});
