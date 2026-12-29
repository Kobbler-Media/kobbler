<script lang="ts">
	import Fields from '../Fields.svelte';
	import IptvExtras from '../livetv/IptvExtras.svelte';
	import TopicPage from '../TopicPage.svelte';

	let { settings }: { settings: Record<string, unknown> } = $props();
</script>

<TopicPage id="iptv">
	<Fields id="iptv" />
	<IptvExtras {settings} />
</TopicPage>
