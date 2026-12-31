<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock-3';
	import FactLinks from './FactLinks.svelte';
	import { factGroups, type FactLine } from './facts.js';

	/** The facts under a title in a hero. What holds them spaces them out. */
	let { facts }: { facts: FactLine } = $props();
</script>

{#each factGroups(facts) as g, i (i)}
	{#if 'chip' in g}
		<span class="chip">{g.chip}</span>
	{:else if 'clock' in g}
		<span class="clock"><Clock size={15} aria-hidden="true" />{g.clock}</span>
	{:else}
		<span>
			{#each g.plain as part, j (j)}{j
					? ' · '
					: ''}{#if typeof part === 'string'}{part}{:else}<FactLinks links={part} />{/if}{/each}
		</span>
	{/if}
{/each}

<style>
	.chip {
		padding: 1px 7px;
		border: 1px solid color-mix(in srgb, var(--text-hi) 55%, transparent);
		border-radius: 5px;
		background: rgba(12, 10, 8, 0.45);
		font-size: 0.86em;
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
	}
	.clock {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		white-space: nowrap;
	}
	.clock :global(svg) {
		color: var(--text-md);
	}
</style>
