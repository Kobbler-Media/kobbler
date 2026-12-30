<script lang="ts">
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';

	let { data } = $props();
</script>

<LibraryPage title="Trending" section={data.section} data={data.list}>
	{#snippet empty()}
		<p>Nothing is trending right now.</p>
	{/snippet}
</LibraryPage>
