<script lang="ts">
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';

	let { data } = $props();
</script>

<LibraryPage title="Popular" section={data.section} data={data.list}>
	{#snippet empty()}
		<p>Nothing popular to show right now.</p>
	{/snippet}
</LibraryPage>
