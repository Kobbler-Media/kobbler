<script lang="ts">
	import { useLayout } from '#lib/player/ui/layout.svelte.js';
	import { behindLabel } from './timeshift.js';

	/** On air, or how far behind it with the way back. */
	let { behind, held, onlive }: { behind: number; held: boolean; onlive: () => void } = $props();
	const layout = useLayout();
	const label = $derived(behindLabel(behind));
</script>

{#if held}
	<button disabled><i></i>Live is paused</button>
{:else if label}
	<button onclick={onlive}>
		<i></i>Go live
		<span>{layout.phone ? label.replace(' behind', '') : label}</span>
	</button>
{:else}
	<b><i></i>Live</b>
{/if}

<style>
	button,
	b {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		min-height: 44px;
		padding: 0 14px;
		border-radius: var(--pill);
		font-weight: 600;
		white-space: nowrap;
	}
	button {
		background: rgb(255 255 255 / 0.14);
	}
	button:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.22);
	}
	button:disabled {
		opacity: 0.6;
	}
	i {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--acc-live);
	}
	span {
		color: var(--text-md);
		font-weight: 500;
	}
	:global(.phone) button {
		min-height: 48px;
	}
</style>
