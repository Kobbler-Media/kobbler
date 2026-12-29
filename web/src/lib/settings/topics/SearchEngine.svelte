<script lang="ts">
	import { SettingRow } from '@koblibs/ui';
	import type { getSearchStatus } from '#lib/api/ops.js';
	import SearchActions from '../analysis/SearchActions.svelte';
	import StatusRow from '../analysis/StatusRow.svelte';
	import { searchLine } from '../analysis/status.js';
	import { serverConfig } from '../config.svelte.js';
	import Fields from '../Fields.svelte';
	import { topicHref } from '../places.js';
	import TopicPage from '../TopicPage.svelte';

	let { status }: { status: Awaited<ReturnType<typeof getSearchStatus>> } = $props();
	const c = $derived(serverConfig.value);
	const embedder = $derived(
		!!c.vision_service_url?.trim() || (c.route_gpu_via_koblem && !!c.koblem_service_url?.trim())
	);
</script>

<TopicPage id="search">
	<StatusRow label="Status" line={searchLine(status, c.semantic_search_enabled)} />
	{#if !embedder}
		<SettingRow
			label="Semantic search needs the image analysis service"
			help="Set its address under Library, Media analysis."
		>
			<a class="btn btn-quiet btn-sm" href={topicHref('library', 'analysis', 'vision_service_url')}>
				Open
			</a>
		</SettingRow>
	{/if}
	<Fields id="search" />
	<SearchActions url={c.meili_url} masterKey={c.meili_master_key} />
</TopicPage>
