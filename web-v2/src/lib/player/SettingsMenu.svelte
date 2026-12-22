<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import type { Snippet } from 'svelte';

	interface Props {
		rate: number;
		level: boolean;
		trimBars: boolean | null;
		onRate: (r: number) => void;
		onLevel: (on: boolean) => void;
		onTrimBars: (on: boolean) => void;
		/** Set for a manager when this title's skip points can be fixed. */
		onFixSkips?: (() => void) | null;
		children?: Snippet;
	}

	let {
		rate,
		level,
		trimBars,
		onRate,
		onLevel,
		onTrimBars,
		onFixSkips = null,
		children
	}: Props = $props();
	const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
</script>

<div class="menu" role="menu" aria-label="Settings">
	<p class="head">Speed</p>
	<div class="rates">
		{#each RATES as r (r)}
			<button
				role="menuitemradio"
				aria-checked={r === rate}
				class={{ on: r === rate }}
				onclick={() => onRate(r)}
			>
				{r === 1 ? 'Normal' : `${r}×`}
			</button>
		{/each}
	</div>
	<hr />
	<button role="menuitemcheckbox" aria-checked={level} class="row" onclick={() => onLevel(!level)}>
		<span class="tick">
			{#if level}<Check size={16} />{/if}
		</span> Even out volume
	</button>
	{#if trimBars !== null}
		<button
			role="menuitemcheckbox"
			aria-checked={trimBars}
			class="row"
			onclick={() => onTrimBars(!trimBars)}
		>
			<span class="tick">
				{#if trimBars}<Check size={16} />{/if}
			</span> Trim black bars
		</button>
	{/if}
	{@render children?.()}
	{#if onFixSkips}
		<hr />
		<button role="menuitem" class="row" onclick={onFixSkips}>
			<span class="tick"><SkipForward size={16} /></span> Fix skip points
		</button>
	{/if}
</div>

<style>
	.menu {
		position: absolute;
		right: 0;
		bottom: 56px;
		width: 270px;
		padding: 8px;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		box-shadow: var(--shadow-lift);
		z-index: 5;
	}
	.head {
		font-size: var(--fs-xs);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-lo);
		padding: 6px 8px;
	}
	.rates {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
	}
	.rates button {
		min-height: var(--hit);
		border-radius: var(--r2);
		font-size: var(--fs-sm);
		background: var(--elev2);
	}
	.rates button.on {
		background: var(--action);
		color: var(--on-action);
		font-weight: 600;
	}
	hr {
		border: 0;
		border-top: 1px solid var(--line-soft);
		margin: 8px 0;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: var(--hit);
		padding: 0 8px;
		border-radius: var(--r2);
		text-align: left;
	}
	.row:hover {
		background: color-mix(in srgb, var(--text-hi) 7%, transparent);
	}
	.tick {
		width: 18px;
		color: var(--action);
		display: grid;
		place-items: center;
	}
</style>
