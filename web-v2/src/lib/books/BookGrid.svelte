<script lang="ts">
	import type { Book } from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import GridCell from '#lib/library/list/GridCell.svelte';
	import { bookTile } from './tiles.js';
	import WantButtons from './WantButtons.svelte';

	/** A short, whole list of books: a shelf, a series, an author's books. */
	let {
		books,
		meta = 'author',
		badge = 'library',
		wanting = false,
		selected,
		ontoggle
	}: {
		books: Book[];
		meta?: 'author' | 'series';
		badge?: 'library' | 'none';
		/** Managers get Want and Skip under each book that isn't here. */
		wanting?: boolean;
		selected?: ReadonlySet<string>;
		ontoggle?: (id: string, shift: boolean) => void;
	} = $props();
</script>

<ul class="poster-grid">
	{#each books as b (b.id)}
		<li>
			<GridCell
				tile={bookTile(b, meta)}
				{badge}
				checked={selected?.has(b.id)}
				active={!!selected?.size}
				ontoggle={ontoggle && ((shift) => ontoggle(b.id, shift))}
			/>
			{#if wanting && auth.canManage}<WantButtons book={b} />{/if}
		</li>
	{/each}
</ul>
