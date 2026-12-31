<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { STARS } from '#lib/media/rating.js';

	/** Your own rating, given or changed. */
	let { mine, onrate }: { mine?: number | null; onrate: (stars: number | null) => void } = $props();

	let hover = $state(0);
	const shown = $derived(hover || mine || 0);
</script>

<div
	class="pick"
	role="radiogroup"
	tabindex="-1"
	aria-label="Your rating"
	onpointerleave={() => (hover = 0)}
>
	{#each Array.from({ length: STARS }, (_, i) => i + 1) as n (n)}
		<button
			role="radio"
			aria-checked={mine === n}
			aria-label="{n} star{n > 1 ? 's' : ''}"
			class={{ on: n <= shown }}
			onpointerenter={() => (hover = n)}
			onclick={() => onrate(mine === n ? null : n)}
		>
			<Star size={24} />
		</button>
	{/each}
	{#if mine}<button class="clear" onclick={() => onrate(null)}>Clear</button>{/if}
</div>

<style>
	.pick {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	button {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		color: var(--text-xlo);
	}
	.on {
		color: var(--action);
	}
	.on :global(svg) {
		fill: currentColor;
	}
	.clear {
		width: auto;
		padding: 0 12px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
</style>
