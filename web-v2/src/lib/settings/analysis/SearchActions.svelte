<script lang="ts">
	import { testSearchConnection } from '#lib/api/ops.js';
	import { reindexTranscripts, triggerReindex } from '#lib/api/search.js';
	import { ActionRow, advanced } from '@koblibs/ui';
	import { testResult } from './status.js';

	let { url, masterKey }: { url: string | null; masterKey: string | null } = $props();

	const withJob = (line: string, jobId: string) => (advanced.on ? `${line} Job ${jobId}.` : line);
</script>

<ActionRow
	label="Test connection"
	help={url ? 'Checks the saved address and key.' : 'Save a Meilisearch address first (Advanced).'}
	button="Test"
	disabled={!url}
	run={async () =>
		testResult(await testSearchConnection({ url: url ?? '', master_key: masterKey ?? '' }))}
/>
<ActionRow
	label="Rebuild search index"
	help="Rebuilds every index from the library. Use it when results look stale."
	button="Rebuild"
	run={async () =>
		withJob(
			'Rebuilding the search index. Results fill in as it runs.',
			(await triggerReindex()).job_id
		)}
/>
<ActionRow
	label="Rebuild transcript index"
	help="Re-reads audiobook transcripts and ebook text. Slow on large libraries."
	button="Rebuild"
	run={async () => withJob('Rebuilding the transcript index.', (await reindexTranscripts()).job_id)}
/>
