import { ApiError } from '#lib/api/client.js';

const UNREACHABLE = "Couldn't reach the server.";

// Server text names hosts, ports and engine internals; the reader gets a sentence instead.
export function speechError(e: unknown): string {
	if (e instanceof TypeError) return UNREACHABLE;
	if (!(e instanceof ApiError)) return 'Read aloud stopped. Try again in a moment.';
	if (e.status === 503 && /not enabled/i.test(e.message))
		return "Read aloud isn't turned on for this server.";
	if (e.status === 401 || e.status === 403) return "This profile can't use read aloud.";
	if (e.status === 400 || e.status === 413) return "This passage couldn't be read aloud.";
	return "The voice service isn't answering. Try again in a moment.";
}

export function followError(e: unknown): string {
	if (e instanceof TypeError) return UNREACHABLE;
	if (e instanceof ApiError && e.status === 404)
		return "The audiobook isn't matched to this ebook yet.";
	return "Couldn't start the audiobook. Try again in a moment.";
}
