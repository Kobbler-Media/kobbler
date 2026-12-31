<script lang="ts" module>
	import type { Component } from 'svelte';

	export interface NavRow {
		/** Left out for a row that opens something over the page. */
		href?: string;
		onclick?: () => void;
		label: string;
		icon: Component;
		/** A plain count, or something happening there. */
		note?: string | null;
		tone?: 'busy' | 'warn';
	}
</script>

<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	let { rows }: { rows: NavRow[] } = $props();
</script>

<ul>
	{#each rows as r (r.label)}
		<li>
			<svelte:element
				this={r.href ? 'a' : 'button'}
				class="row"
				href={r.href}
				role={r.href ? undefined : 'button'}
				aria-haspopup={r.href ? undefined : 'dialog'}
				onclick={r.onclick}
			>
				<r.icon size={20} strokeWidth={1.8} aria-hidden="true" />
				<span class="label">{r.label}</span>
				{#if r.note}<span class="note {r.tone ?? ''}">{r.note}</span>{/if}
				<ChevronRight size={18} aria-hidden="true" />
			</svelte:element>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 4px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	.row {
		width: 100%;
		text-align: left;
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 50px;
		padding: 0 12px;
		border-radius: var(--r2);
	}
	.row:hover {
		background: var(--elev2);
	}
	.row :global(svg) {
		flex: none;
		color: var(--text-md);
	}
	.row :global(svg:last-child) {
		color: var(--text-lo);
	}
	.label {
		flex: 1;
		font-weight: 600;
	}
	.note {
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.note.busy,
	.note.warn {
		padding: 2px 8px;
		border-radius: var(--pill);
		font-size: var(--fs-xs);
		font-weight: 600;
		background: color-mix(in srgb, var(--acc-down) 18%, transparent);
		color: var(--acc-down);
	}
	.note.warn {
		background: color-mix(in srgb, var(--err) 18%, transparent);
		color: var(--err);
	}
</style>
