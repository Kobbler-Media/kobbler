<script lang="ts">
	import type { TtsStatus } from '#lib/api/voices.js';
	import TtsStatusRow from '../audio/TtsStatusRow.svelte';
	import TtsTest from '../audio/TtsTest.svelte';
	import { serverConfig } from '../config.svelte.js';
	import Fields from '../Fields.svelte';
	import TopicPage from '../TopicPage.svelte';

	let { status }: { status: TtsStatus | null } = $props();
</script>

<TopicPage id="tts">
	<TtsStatusRow {status} enabled={serverConfig.value.tts_enabled} />
	<Fields id="tts" />
	<TtsTest config={serverConfig.value} />
</TopicPage>
