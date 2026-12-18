import type { TestConnectionResult } from '#lib/api/wanted.js';

// The endpoint answers 200 with success false and the raw client error.
export function kobloadTestLine(r: TestConnectionResult): string {
	if (r.success) return 'Connected to Kobload.';
	throw new Error(friendlyKobloadError(r.message));
}

export function friendlyKobloadError(message: string): string {
	if (/base url is not configured/i.test(message)) return 'Save a Kobload address first.';
	if (/api key is not configured/i.test(message)) return 'Save a Kobload API key first.';
	if (/\b401\b|unauthori[sz]ed/i.test(message))
		return 'Kobload rejected the API key. Create a new one in Kobload under Settings, API keys.';
	if (
		/\b502\b|bad gateway|error sending request|connection refused|dns error|timed out/i.test(
			message
		)
	)
		return 'Cannot reach Kobload. Check the address and that Kobload is running.';
	return message;
}
