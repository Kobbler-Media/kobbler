<script lang="ts">
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import { useLayout } from '../ui/layout.svelte.js';
	import type { Offer } from '../prompt.js';

	let { offer, onclick }: { offer: Offer; onclick: () => void } = $props();
	const layout = useLayout();
	const label = $derived(offer.kind === 'next' ? 'Next episode' : offer.label);
</script>

<button {onclick}>
	<SkipForward size={18} />{label}
	{#if offer.kind === 'skip' && offer.extra}<span>{offer.extra}</span>{/if}
	{#if !layout.phone}<kbd>S</kbd>{/if}
</button>

<style>
	button {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		min-height: 48px;
		padding: 0 20px;
		border-radius: var(--pill);
		background: var(--elev2);
		font-size: 16px;
		font-weight: 600;
		white-space: nowrap;
	}
	button:hover {
		background: #5a5245;
	}
	span {
		font-weight: 500;
		opacity: 0.65;
	}
	kbd {
		padding: 1px 6px;
		border: 1.5px solid currentColor;
		border-radius: 6px;
		font: 600 13px var(--font);
		opacity: 0.7;
	}
	:global(.phone) button {
		padding: 0 14px;
		font-size: 14px;
	}
</style>
