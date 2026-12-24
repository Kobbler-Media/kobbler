<script lang="ts">
	import { updateVideoMetadataProvider } from '#lib/api/providers.js';
	import { updateMetadataProvider } from '#lib/api/settings.js';
	import ProviderList from '../library/ProviderList.svelte';
	import type { ProviderLike } from '../library/providers.js';
	import Fields from '../Fields.svelte';
	import { anyOffered } from '../inUse.js';
	import TopicPage from '../TopicPage.svelte';

	let { books, video }: { books: ProviderLike[]; video: ProviderLike[] } = $props();
</script>

<TopicPage id="metadata">
	{#if anyOffered('movies', 'tv', 'sports')}
		<ProviderList
			heading="Movies and TV"
			providers={video}
			update={updateVideoMetadataProvider}
			empty="No movie or TV providers are available."
		/>
	{/if}
	{#if anyOffered('books', 'audiobooks')}
		<ProviderList
			heading="Books"
			providers={books}
			update={updateMetadataProvider}
			empty="No book providers are available."
		/>
	{/if}
	<Fields id="metadata" />
</TopicPage>
