<script lang="ts">
	import { updateSubtitleProvider } from '#lib/api/providers.js';
	import ProviderList from '../library/ProviderList.svelte';
	import type { ProviderLike } from '../library/providers.js';
	import TopicPage from '../TopicPage.svelte';

	let { providers }: { providers: ProviderLike[] } = $props();
</script>

<TopicPage id="subtitles">
	<ProviderList
		{providers}
		update={updateSubtitleProvider}
		empty="No subtitle providers are available."
	/>
</TopicPage>
