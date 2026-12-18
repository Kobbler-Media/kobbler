<script lang="ts">
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import DebridRow from '#lib/settings/playback/DebridRow.svelte';
	import StremioSection from '#lib/settings/playback/StremioSection.svelte';

	let { data } = $props();
</script>

<GroupPage id="playback">
	<ConfigSection id="playback" config={data.config} />
	<ConfigSection id="transcoding" config={data.config} />
	<ConfigSection id="cast" config={data.config} />
	<StremioSection account={data.stremioAccount} keys={data.stremioKeys} />
	<ConfigSection id="debrid" config={data.config}>
		{#snippet before()}
			<DebridRow kobloadUrl={data.config.kobload_base_url} />
		{/snippet}
	</ConfigSection>
</GroupPage>
