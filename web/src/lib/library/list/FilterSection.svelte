<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { Snippet } from 'svelte';

	/** One line until it is opened, and opening one closes the last. */
	let {
		title,
		value,
		on,
		children
	}: {
		title: string;
		/** What it is set to. */
		value: string;
		/** That is not what it starts on. */
		on: boolean;
		children: Snippet;
	} = $props();
</script>

<details name="filters">
	<summary>
		<span class="title">{title}</span>
		<span class={['value', { on }]}>{value}</span>
		<ChevronDown size={18} aria-hidden="true" />
	</summary>
	<div class="fields">{@render children()}</div>
</details>

<style>
	details + :global(details) {
		border-top: 1px solid var(--line-soft);
	}
	summary {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 54px;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	.title {
		flex: none;
		font-weight: 700;
	}
	.value {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		text-align: right;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.value.on {
		color: var(--action);
		font-weight: 600;
	}
	summary > :global(svg) {
		flex: none;
		color: var(--text-lo);
		transition: rotate 0.15s;
	}
	details[open] > summary > :global(svg) {
		rotate: 180deg;
	}
	.fields {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px 12px;
		padding: 4px 0 20px;
	}
	.fields > :global(*) {
		grid-column: 1 / -1;
	}
	/* The two ends of a range stand side by side. */
	.fields > :global(.half) {
		grid-column: auto;
	}
	@media (prefers-reduced-motion: reduce) {
		summary > :global(svg) {
			transition: none;
		}
	}
</style>
