<script lang="ts">
	import LibraryPage from '#lib/library/list/LibraryPage.svelte';
	import NewPersonSheet from '#lib/library/NewPersonSheet.svelte';
	import { people } from '#lib/library/peopleList.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();
	let adding = $state(false);
</script>

<LibraryPage
	title="People"
	section={people}
	{data}
	add={auth.canManage ? { label: 'Add a person', run: () => (adding = true) } : undefined}
>
	{#snippet empty()}
		<p>No people yet. They arrive with the cast and crew of your movies and shows.</p>
	{/snippet}
</LibraryPage>

{#if adding}<NewPersonSheet onClose={() => (adding = false)} />{/if}
