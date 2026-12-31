<script lang="ts">
	import DiscoverListPage from '#lib/library/DiscoverListPage.svelte';

	let { data } = $props();
</script>

<DiscoverListPage name="upcoming" nothing="Nothing on its way right now." {data} />
