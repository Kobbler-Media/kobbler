<script lang="ts">
	import DiscoverListPage from '#lib/library/DiscoverListPage.svelte';

	let { data } = $props();
</script>

<DiscoverListPage
	name="new"
	title="New releases"
	nothing="Nothing new came out in the past three months."
	{data}
/>
