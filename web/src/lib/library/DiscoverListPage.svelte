<script lang="ts">
	import type { DiscoverListName } from '#lib/api/discover.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import AddHomeRow from './AddHomeRow.svelte';
	import { LIST_TITLES, rowParams, type ListedTitle } from './discoverLists.js';
	import LibraryPage from './list/LibraryPage.svelte';
	import type { ListData, Section } from './list/section.js';

	let {
		name,
		nothing,
		data
	}: {
		name: DiscoverListName;
		/** What to say when the whole list is empty. */
		nothing: string;
		data: { section: Section<ListedTitle>; list: ListData<ListedTitle>; title: string };
	} = $props();

	let adding = $state(false);
	const view = $derived(data.list.state);
	const kind = $derived(data.section.spec.filters.find((f) => f.id === view.filter)?.label ?? '');
</script>

<LibraryPage
	title={data.title}
	headed
	section={data.section}
	data={data.list}
	add={auth.isAdmin ? { label: 'Add to Home', run: () => (adding = true) } : undefined}
>
	{#snippet empty()}
		<p>{nothing}</p>
	{/snippet}
</LibraryPage>

{#if adding}
	<AddHomeRow
		row={{ list: name, params: rowParams(view) }}
		suggested={[LIST_TITLES[name], view.genre, view.filter === 'all' ? '' : kind]
			.filter(Boolean)
			.join(' ')}
		onclose={() => (adding = false)}
	/>
{/if}
