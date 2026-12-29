<script lang="ts">
	import type { Book } from '#lib/api/types.js';
	import { route } from '#lib/shell/link.js';
	import { byAuthor } from './authorBooks.js';
	import { inLibrary } from './want.js';
	import BookSection from './BookSection.svelte';

	let { books }: { books: Book[] } = $props();

	// Past this many series, reaching one by scrolling gets slow.
	const JUMP_FROM = 6;

	const groups = $derived(byAuthor(books));
	const anchor = (id: string) => `in-${id}`;
</script>

{#if groups.series.length >= JUMP_FROM}
	<nav aria-label="Series">
		{#each groups.series as s (s.id)}
			<a class="btn btn-quiet btn-sm" href="#{anchor(s.id)}">
				{s.name} <span class="muted">{s.books.length}</span>
			</a>
		{/each}
	</nav>
{/if}
{#each groups.series as s (s.id)}
	<BookSection
		id={anchor(s.id)}
		title={s.name}
		href={route('/series/[id]', { id: s.id })}
		owned={s.owned}
		books={s.books}
		meta="series"
	/>
{/each}
{#if groups.standalone.length}
	<BookSection
		title="Standalone books"
		owned={groups.standalone.filter(inLibrary).length}
		books={groups.standalone}
	/>
{/if}

<style>
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	@media (max-width: 699px) {
		nav {
			flex-wrap: nowrap;
			overflow-x: auto;
			margin-inline: calc(-1 * var(--gutter));
			padding-inline: var(--gutter);
			scrollbar-width: none;
		}
		nav a {
			flex: none;
		}
	}
</style>
