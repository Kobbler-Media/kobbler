<script lang="ts">
	import { updateVideoMetadataProvider } from '#lib/api/providers.js';
	import { updateMetadataProvider } from '#lib/api/settings.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import ProviderList from '../library/ProviderList.svelte';
	import type { ProviderLike } from '../library/providers.js';
	import Fields from '../Fields.svelte';
	import TopicPage from '../TopicPage.svelte';

	let { books, video }: { books: ProviderLike[]; video: ProviderLike[] } = $props();
	const on = (...ids: string[]) => ids.some((id) => auth.offered.has(id));
</script>

<TopicPage id="metadata">
	{#if on('movies', 'tv', 'sports')}
		<ProviderList
			heading="Movies and TV"
			providers={video}
			update={updateVideoMetadataProvider}
			empty="No movie or TV providers are available."
		/>
	{/if}
	{#if on('books', 'audiobooks')}
		<ProviderList
			heading="Books"
			providers={books}
			update={updateMetadataProvider}
			empty="No book providers are available."
		/>
	{/if}
	<Fields id="metadata" />
</TopicPage>
