<script lang="ts">
	import Fields from '../Fields.svelte';
	import TopicPage from '../TopicPage.svelte';

	let { id }: { id: string } = $props();
</script>

<TopicPage {id}><Fields {id} /></TopicPage>
