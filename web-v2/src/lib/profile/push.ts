export interface PushNotice {
	title: string;
	body: string;
	/** Where a click goes: the item when the push names one, else the notifications panel. */
	open: string;
}

/** Pushes carry the server's NotificationPayload, whose url is a web v1 path; toApp maps it onto a v2 route. */
export function pushNotice(
	data: unknown,
	toApp: (v1Path: string) => string,
	fallback: string
): PushNotice {
	const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
	const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : '');
	const url = text(d.url);
	return {
		title: text(d.title) || 'kobbler',
		body: text(d.message) || text(d.body),
		open: url.startsWith('/') ? toApp(url) : fallback
	};
}

export function vapidKey(b64url: string): Uint8Array<ArrayBuffer> {
	const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4))
		.replace(/-/g, '+')
		.replace(/_/g, '/');
	const raw = atob(b64);
	const out = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

export function keyB64Url(buf: ArrayBuffer | null): string {
	if (!buf) return '';
	return btoa(String.fromCharCode(...new Uint8Array(buf)))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
}
