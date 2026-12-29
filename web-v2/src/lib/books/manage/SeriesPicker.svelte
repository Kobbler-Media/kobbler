<script lang="ts">
	import { onDestroy } from 'svelte';
	import { errorText } from '@koblibs/ui';
	import { getSeries } from '#lib/api/index.js';
	import type { SeriesSummary } from '#lib/api/types.js';
	import { joinMeta } from '#lib/media/format.js';
	import { plural } from '../collection.js';

	let {
		listed,
		onpick
	}: {
		/** Ids of the series the book is in already. */
		listed: (string | null)[];
		onpick: (s: { id: string | null; name: string }) => void;
	} = $props();

	let q = $state('');
	let hits = $state<SeriesSummary[] | null>(null);
	let error = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let seq = 0;

	const typed = $derived(q.trim());
	const exact = $derived(hits?.some((h) => h.name.toLowerCase() === typed.toLowerCase()));

	onDestroy(() => clearTimeout(timer));

	function lookup() {
		clearTimeout(timer);
		const mine = ++seq;
		hits = null;
		error = '';
		if (!typed) return;
		timer = setTimeout(async () => {
			try {
				const page = await getSeries({ search: typed, limit: 8, include_no_books: true });
				if (mine === seq) hits = page.items;
			} catch (e) {
				if (mine === seq) error = errorText(e, 'Search failed');
			}
		}, 250);
	}

	function choose(id: string | null, name: string) {
		onpick({ id, name });
		q = '';
		hits = null;
	}
</script>

<input
	class="input"
	type="search"
	placeholder="Add to a series"
	aria-label="Add to a series"
	autocomplete="off"
	bind:value={q}
	oninput={lookup}
	onkeydown={(e) => e.key === 'Enter' && e.preventDefault()}
/>
{#if error}<p class="err" role="alert">{error}</p>{/if}
{#if typed && hits}
	<ul>
		{#each hits.filter((h) => !listed.includes(h.id)) as h (h.id)}
			<li>
				<button type="button" onclick={() => choose(h.id, h.name)}>
					<span>{h.name}</span>
					<span class="muted">
						{joinMeta(h.authors[0]?.name, h.book_count > 0 && plural(h.book_count, 'book'))}
					</span>
				</button>
			</li>
		{/each}
		{#if !exact}
			<li>
				<button type="button" class="new" onclick={() => choose(null, typed)}>
					Add "{typed}" as a new series
				</button>
			</li>
		{/if}
	</ul>
{/if}

<style>
	ul {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	button {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--r2);
		text-align: left;
	}
	button:hover,
	button:focus-visible {
		background: var(--elev2);
	}
	.muted {
		font-size: var(--fs-sm);
	}
	.new {
		color: var(--action);
		font-weight: 600;
	}
	.err {
		color: var(--err);
	}
</style>
