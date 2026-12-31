<script lang="ts">
	import DiscoverListPage from '#lib/library/DiscoverListPage.svelte';

	let { data } = $props();
</script>

<DiscoverListPage name="new" nothing="Nothing new came out in the past three months." {data} />
