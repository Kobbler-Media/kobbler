// The SPA is always served same-origin with the API (vite proxy in dev, the
// front nginx in production), so auth is the httpOnly kobbler_session cookie.

type UnauthorizedHandler = (path: string) => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
	unauthorizedHandler = fn;
}

export function notifyUnauthorized(path: string): void {
	unauthorizedHandler?.(path);
}
