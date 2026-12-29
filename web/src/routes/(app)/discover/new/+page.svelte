<script lang="ts">
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';

	let { data } = $props();
</script>

<LibraryPage title="New releases" section={data.section} data={data.list}>
	{#snippet empty()}
		<p>Nothing new came out in the past three months.</p>
	{/snippet}
</LibraryPage>
