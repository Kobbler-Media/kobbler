import { getTranscriptBacklog, getTtsStatus } from '#lib/api/audiobooks.js';
import { must } from '#lib/api/load.js';
import { getSystemConfig } from '#lib/api/settings.js';

export async function load({ parent }) {
	await parent();
	// Status and backlog are optional: a speech service that is down, or a
	// backlog query that fails, shows inline instead of failing the page.
	const [config, tts, backlog] = await Promise.all([
		must(getSystemConfig()),
		getTtsStatus().catch(() => null),
		getTranscriptBacklog().catch(() => null)
	]);
	return { config, tts, backlog };
}
