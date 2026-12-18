<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { FILTERS, SORTS, type ListState } from './list.js';
	import type { TvGenreCount } from '#lib/api/index.js';

	let {
		state: s,
		genres,
		manage,
		onchange
	}: {
		state: ListState;
		genres: TvGenreCount[];
		manage: boolean;
		onchange: (next: ListState, opts?: { typing?: boolean }) => void;
	} = $props();

	// Only a real change of the query (back/forward, Clear filters) overwrites what's typed.
	const urlQ = $derived(s.q);
	let q = $derived(urlQ);
	let timer: ReturnType<typeof setTimeout> | undefined;
	function typed(v: string) {
		q = v;
		clearTimeout(timer);
		timer = setTimeout(() => onchange({ ...s, q: v.trim() }, { typing: true }), 300);
	}
	$effect(() => () => clearTimeout(timer));
</script>

<div class="bar">
	<div class="filters" role="radiogroup" aria-label="Show">
		{#each FILTERS as f (f.id)}
			<button
				role="radio"
				aria-checked={s.filter === f.id}
				class="chip"
				onclick={() => onchange({ ...s, filter: f.id })}
			>
				{f.label}
			</button>
		{/each}
	</div>
	<div class="right">
		{#if genres.length}
			<select
				class="select"
				aria-label="Genre"
				value={s.genre}
				onchange={(e) => onchange({ ...s, genre: e.currentTarget.value })}
			>
				<option value="">All genres</option>
				{#each genres as g (g.name)}<option value={g.name}>{g.name} ({g.count})</option>{/each}
			</select>
		{/if}
		<select
			class="select"
			aria-label="Sort"
			value={s.sort}
			onchange={(e) => onchange({ ...s, sort: e.currentTarget.value as ListState['sort'] })}
		>
			{#each SORTS.filter((x) => manage || !x.manage) as o (o.id)}<option value={o.id}>
					{o.label}
				</option>{/each}
		</select>
		<div class="search">
			<Search size={16} />
			<input
				class="input"
				type="search"
				placeholder="Filter shows"
				aria-label="Filter shows"
				value={q}
				oninput={(e) => typed(e.currentTarget.value)}
			/>
			{#if q}<button
					class="icon-btn clear"
					aria-label="Clear filter"
					onclick={() => {
						q = '';
						clearTimeout(timer);
						onchange({ ...s, q: '' });
					}}
				>
					<X size={16} />
				</button>{/if}
		</div>
	</div>
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px 16px;
		flex-wrap: wrap;
		margin-bottom: 20px;
	}
	.filters {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		scrollbar-width: none;
		max-width: 100%;
	}
	.chip {
		flex: none;
		min-height: var(--hit);
		padding: 0 16px;
		border-radius: var(--pill);
		background: var(--elev1);
		color: var(--text-md);
		font-weight: 600;
	}
	.chip:hover {
		background: var(--elev2);
	}
	.chip[aria-checked='true'] {
		background: var(--text-hi);
		color: var(--bg);
	}
	.right {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		flex: 1 1 auto;
		justify-content: flex-end;
	}
	.right .select {
		width: auto;
		max-width: 200px;
	}
	.search {
		position: relative;
		display: flex;
		align-items: center;
		flex: 0 1 240px;
		min-width: 160px;
	}
	.search :global(svg:first-child) {
		position: absolute;
		left: 12px;
		color: var(--text-lo);
		pointer-events: none;
	}
	.search .input {
		padding-left: 36px;
		padding-right: 40px;
		width: 100%;
	}
	.clear {
		position: absolute;
		right: 2px;
	}
	@media (max-width: 699px) {
		.right {
			justify-content: stretch;
		}
		.right .select {
			flex: 1 1 140px;
			max-width: none;
		}
		.search {
			flex: 1 1 100%;
		}
	}
</style>
