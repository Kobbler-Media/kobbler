<script lang="ts">
	import { testSearchConnection } from '#lib/api/ops.js';
	import { reindexTranscripts, triggerReindex } from '#lib/api/search.js';
	import { ActionRow } from '@koblibs/ui';
	import { testResult } from './status.js';

	let { url, masterKey }: { url: string | null; masterKey: string | null } = $props();
</script>

<ActionRow
	label="Test connection"
	help={url ? 'Checks the saved address and key.' : 'Save a Meilisearch address first.'}
	button="Test"
	disabled={!url}
	run={async () =>
		testResult(await testSearchConnection({ url: url ?? '', master_key: masterKey ?? '' }))}
/>
<ActionRow
	label="Rebuild search index"
	help="Rebuilds every index from the library. Use it when results look stale."
	button="Rebuild"
	run={async () => (
		await triggerReindex(),
		'Rebuilding the search index. Results fill in as it runs.'
	)}
/>
<ActionRow
	label="Rebuild transcript index"
	help="Re-reads audiobook transcripts and ebook text. Slow on large libraries."
	button="Rebuild"
	run={async () => (await reindexTranscripts(), 'Rebuilding the transcript index.')}
/>
