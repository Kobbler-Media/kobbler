<script lang="ts">
	import SearchActions from '#lib/settings/analysis/SearchActions.svelte';
	import StatusRow from '#lib/settings/analysis/StatusRow.svelte';
	import { searchLine } from '#lib/settings/analysis/status.js';
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import { SettingRow } from '@koblibs/ui';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const c = $derived(data.config);
	const koblemActive = $derived(!!c.koblem_service_url?.trim());
	const embedderActive = $derived(
		!!c.vision_service_url?.trim() || (c.route_gpu_via_koblem && koblemActive)
	);
</script>

<GroupPage id="search">
	<ConfigSection id="search" config={c}>
		{#snippet before()}
			<StatusRow label="Status" line={searchLine(data.searchStatus, c.semantic_search_enabled)} />
			{#if !embedderActive}
				<SettingRow
					label="Semantic search needs the image analysis service"
					help="Set it under Library, Media analysis, in the Advanced view."
				>
					<a
						class="btn btn-quiet btn-sm"
						href={link('/settings/library', { find: 'vision_service_url' })}
					>
						Open
					</a>
				</SettingRow>
			{/if}
		{/snippet}
		{#snippet after()}
			<SearchActions url={c.meili_url} masterKey={c.meili_master_key} />
		{/snippet}
	</ConfigSection>
	<ConfigSection id="assistant" config={c}>
		{#snippet before()}
			{#if c.chat_enabled && koblemActive}
				<SettingRow
					label="Running on local AI"
					help="The assistant uses Koblem, so the provider settings below are ignored. Clear the Koblem address to use a provider."
				/>
			{/if}
		{/snippet}
	</ConfigSection>
	<ConfigSection id="koblem" config={c} />
</GroupPage>
