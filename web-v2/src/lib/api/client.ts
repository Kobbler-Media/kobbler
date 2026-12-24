import { notifyUnauthorized } from './config.js';

/**
 * Build a query string from a params object.
 * Undefined/null values are filtered out.
 * Numbers are converted to strings.
 * Returns empty string if no valid params, otherwise '?key=value&...'
 */
export function buildQueryString(
	params: Record<string, string | number | boolean | undefined | null>
): string {
	const searchParams = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== null && value !== '') {
			searchParams.set(key, String(value));
		}
	}
	const qs = searchParams.toString();
	return qs ? `?${qs}` : '';
}

/**
 * Inflight request deduplication. Concurrent calls with the same cache key
 * share a single in-flight promise. The entry is cleared once the promise
 * settles, so subsequent calls start fresh.
 */
const inflight = new Map<string, Promise<unknown>>();

export function dedup<T>(key: string, fn: () => Promise<T>): Promise<T> {
	const existing = inflight.get(key);
	if (existing) return existing as Promise<T>;
	const p = fn().finally(() => inflight.delete(key));
	inflight.set(key, p);
	return p;
}

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
		public reason?: string,
		public detail?: string,
		/** What went wrong, for code to act on: `tuners_busy`. */
		public code?: string
	) {
		super(message);
		this.name = 'ApiError';
	}
}

export function optionalString(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

type FetchOptions = Parameters<typeof fetch>[1];

/**
 * fetch() against the configured API base: absolute URL, session cookies, and
 * the bearer token when one is set. Use this for anything that is not plain
 * JSON (multipart uploads, blob downloads); `request` wraps it for JSON.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
	const response = await fetch(path, { credentials: 'include', ...init });
	if (response.status === 401) notifyUnauthorized(path);
	return response;
}

export async function request<T>(path: string, options: FetchOptions = {}): Promise<T> {
	const headers: Record<string, string> = {};
	if (options.body) {
		headers['Content-Type'] = 'application/json';
	}
	const response = await apiFetch(path, {
		...options,
		headers: {
			...headers,
			...(options.headers as Record<string, string> | undefined)
		}
	});

	if (!response.ok) {
		let message = `Request failed: ${response.status}`;
		let reason: string | undefined;
		let detail: string | undefined;
		let code: string | undefined;
		const text = await response.text().catch(() => '');
		try {
			const error = JSON.parse(text);
			message = optionalString(error?.message) ?? optionalString(error?.error) ?? message;
			reason = optionalString(error?.reason);
			detail = optionalString(error?.detail);
			code = optionalString(error?.code);
		} catch {
			message = optionalString(text) ?? optionalString(response.statusText) ?? message;
		}
		throw new ApiError(response.status, message, reason, detail, code);
	}

	// Handle empty responses (204 No Content, 201 Created with no body, etc.)
	const contentLength = response.headers.get('content-length');
	if (response.status === 204 || contentLength === '0') {
		return undefined as T;
	}

	const text = await response.text();
	if (!text) {
		return undefined as T;
	}

	return JSON.parse(text);
}
