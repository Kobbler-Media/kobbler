<script lang="ts">
	import type { SortKind } from './inbox.js';

	let {
		filters,
		value,
		onpick
	}: {
		filters: { id: SortKind | 'all'; label: string; count: number }[];
		value: string;
		onpick: (id: SortKind | 'all') => void;
	} = $props();
</script>

<div class="filters" role="group" aria-label="Show">
	{#each filters as f (f.id)}
		<button
			type="button"
			class:on={value === f.id}
			aria-pressed={value === f.id}
			onclick={() => onpick(f.id)}
		>
			{f.label} · {f.count}
		</button>
	{/each}
</div>

<style>
	.filters {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		scrollbar-width: none;
		min-width: 0;
	}
	button {
		flex: none;
		min-height: 40px;
		padding: 0 16px;
		border-radius: var(--pill);
		border: 1px solid var(--line-soft);
		color: var(--text-md);
		font-weight: 600;
		font-size: var(--fs-sm);
		white-space: nowrap;
	}
	button.on {
		background: var(--elev2);
		border-color: var(--line);
		color: var(--text-hi);
	}
</style>
