<script lang="ts">
	let {
		options,
		value,
		onchange,
		label
	}: {
		/** `partial` counts are only what has loaded so far, shown as "30+". */
		options: { id: string; label: string; count?: number; partial?: boolean }[];
		value: string;
		onchange: (id: string) => void;
		label: string;
	} = $props();
</script>

<div class="seg" role="group" aria-label={label}>
	{#each options as o (o.id)}
		<button type="button" aria-pressed={value === o.id} onclick={() => onchange(o.id)}>
			{o.label}{#if o.count != null}<span class="n">{o.count}{o.partial ? '+' : ''}</span>{/if}
		</button>
	{/each}
</div>

<style>
	.seg {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		padding: 0 16px;
		border-radius: var(--pill);
		border: 1px solid var(--line-soft);
		color: var(--text-md);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	button:hover {
		color: var(--text-hi);
		border-color: var(--line);
	}
	button[aria-pressed='true'] {
		background: var(--text-hi);
		border-color: var(--text-hi);
		color: var(--bg);
	}
	@media (max-width: 699px) {
		.seg {
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
			margin-inline: -16px;
			padding-inline: 16px;
		}
		button {
			flex: none;
		}
	}
	.n {
		font-variant-numeric: tabular-nums;
		opacity: 0.75;
	}
</style>
