<script lang="ts">
	import BookTools from '#lib/settings/audio/BookTools.svelte';
	import TranscriptBacklog from '#lib/settings/audio/TranscriptBacklog.svelte';
	import TtsStatusRow from '#lib/settings/audio/TtsStatusRow.svelte';
	import TtsTest from '#lib/settings/audio/TtsTest.svelte';
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';

	let { data } = $props();
</script>

<GroupPage id="audio">
	<ConfigSection id="tts" config={data.config}>
		{#snippet before()}
			<TtsStatusRow status={data.tts} enabled={data.config.tts_enabled} />
		{/snippet}
		{#snippet after()}
			<TtsTest config={data.config} />
		{/snippet}
	</ConfigSection>
	<ConfigSection id="transcripts" config={data.config}>
		{#snippet after()}
			<TranscriptBacklog initial={data.backlog} mode={data.config.transcript_mode} />
		{/snippet}
	</ConfigSection>
	<BookTools />
</GroupPage>
