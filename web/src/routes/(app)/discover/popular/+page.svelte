<script lang="ts">
	import DiscoverListPage from '#lib/library/DiscoverListPage.svelte';

	let { data } = $props();
</script>

<DiscoverListPage
	name="popular"
	title="Popular"
	nothing="Nothing popular to show right now."
	{data}
/>
