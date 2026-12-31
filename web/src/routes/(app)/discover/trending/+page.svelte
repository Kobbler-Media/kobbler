<script lang="ts">
	import DiscoverListPage from '#lib/library/DiscoverListPage.svelte';

	let { data } = $props();
</script>

<DiscoverListPage
	name="trending"
	title="Trending"
	nothing="Nothing is trending right now."
	{data}
/>
