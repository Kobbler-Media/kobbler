<script lang="ts">
	import DiscoverListPage from '#lib/library/DiscoverListPage.svelte';

	let { data } = $props();
</script>

<DiscoverListPage name="upcoming" title="Upcoming" nothing="Nothing on its way right now." {data} />
