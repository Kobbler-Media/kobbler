<script lang="ts">
	import Check from '@lucide/svelte/icons/check';

	let {
		label,
		detail = '',
		on,
		onclick
	}: { label: string; detail?: string; on: boolean; onclick: () => void } = $props();
</script>

<button role="radio" aria-checked={on} {onclick}>
	{#if on}<Check size={20} />{:else}<i></i>{/if}
	<span>
		{label}{#if detail}<small>{detail}</small>{/if}
	</span>
</button>

<style>
	button {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 44px;
		padding: 4px 12px;
		border-radius: 10px;
		font-weight: 500;
		line-height: 1.25;
		text-align: left;
	}
	button:hover {
		background: rgb(255 255 255 / 0.1);
	}
	button :global(svg) {
		flex: none;
		color: var(--action);
	}
	i {
		flex: none;
		width: 20px;
	}
	span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		color: var(--text-lo);
		font-size: 13px;
	}
	:global(.phone) button {
		gap: 8px;
		min-height: 48px;
		padding: 4px 10px;
	}
	:global(.phone) button[aria-checked='true'] {
		background: rgb(255 255 255 / 0.14);
	}
</style>
