export type Look = 'v2' | 'classic';

// Read by web/nginx.conf, which serves one web app or the other per browser.
export function lookCookie(look: Look): string {
	return `kobbler_ui=${look}; path=/; max-age=31536000; samesite=lax`;
}

export function switchLook(look: Look): void {
	document.cookie = lookCookie(look);
	location.assign('/');
}
