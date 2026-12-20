<script lang="ts">
	import type { TranscriptBacklog as Backlog } from '#lib/api/types.js';
	import TranscriptBacklog from '../audio/TranscriptBacklog.svelte';
	import { serverConfig } from '../config.svelte.js';
	import Fields from '../Fields.svelte';
	import TopicPage from '../TopicPage.svelte';

	let { backlog }: { backlog: Backlog | null } = $props();
</script>

<TopicPage id="transcripts">
	<Fields id="transcripts" />
	<TranscriptBacklog initial={backlog} mode={serverConfig.value.transcript_mode} />
</TopicPage>
