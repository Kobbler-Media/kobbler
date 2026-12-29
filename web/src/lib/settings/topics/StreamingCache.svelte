<script lang="ts">
	import { serverConfig } from '../config.svelte.js';
	import Fields from '../Fields.svelte';
	import DebridRow from '../playback/DebridRow.svelte';
	import TopicPage from '../TopicPage.svelte';
</script>

<TopicPage id="debrid">
	<Fields id="debrid" />
	<DebridRow kobloadUrl={serverConfig.value.kobload_base_url} />
</TopicPage>
