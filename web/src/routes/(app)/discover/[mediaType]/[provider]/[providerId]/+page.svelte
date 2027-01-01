<script lang="ts">
	import DiscoverBook from '#lib/library/DiscoverBook.svelte';
	import DiscoverVideo from '#lib/library/DiscoverVideo.svelte';
	import { parseDiscoverDetail } from '#lib/library/discoverDetail.js';

	let { data } = $props();
	const title = $derived(parseDiscoverDetail(data.detail));
</script>

<svelte:head><title>{title.title} · kobbler</title></svelte:head>

{#if data.mediaType === 'movie' || data.mediaType === 'tv'}
	<DiscoverVideo
		kind={data.mediaType}
		provider={data.provider}
		providerId={data.providerId}
		{title}
		online={data.online}
	/>
{:else}
	<DiscoverBook provider={data.provider} providerId={data.providerId} {title} />
{/if}
