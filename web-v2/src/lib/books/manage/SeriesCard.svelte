<script lang="ts">
	import type { Book } from '#lib/api/types.js';
	import { ManageCard } from '@koblibs/ui';
	import { route } from '#lib/shell/link.js';
	import { membershipsOf } from '../memberships.js';
	import { seriesIndex } from '../tiles.js';
	import SeriesEdit from './SeriesEdit.svelte';

	let { book }: { book: Book } = $props();

	let editing = $state(false);
	const series = $derived(membershipsOf(book));
</script>

<ManageCard title="Series">
	{#if series.length}
		<ul>
			{#each series as s (s.series_id)}
				<li>
					<a href={route('/series/[id]', { id: s.series_id })}>{s.series_name}</a>
					{#if s.series_index != null}<span class="muted">#{seriesIndex(s.series_index)}</span>{/if}
					{#if s.is_primary && series.length > 1}<span class="muted">Main series</span>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted small">Not part of a series.</p>
	{/if}
	<div>
		<button class="btn btn-quiet btn-sm" onclick={() => (editing = true)}>
			{series.length ? 'Edit series…' : 'Add to a series…'}
		</button>
	</div>
</ManageCard>

{#if editing}<SeriesEdit {book} onClose={() => (editing = false)} />{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
	}
	li {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
	}
	a {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	a:hover {
		color: var(--action);
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
