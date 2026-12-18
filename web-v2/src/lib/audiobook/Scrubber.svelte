<script lang="ts">
	import { formatClock } from './timeline.js';

	let {
		value,
		max,
		marks = [],
		rate = 1,
		onseek
	}: {
		value: number;
		max: number;
		marks?: number[];
		rate?: number;
		onseek: (s: number) => void;
	} = $props();

	// While dragging the thumb follows the pointer, not playback.
	let drag = $state<number | null>(null);
	const shown = $derived(drag ?? value);
	const pct = (s: number) => (max > 0 ? Math.min(100, (s / max) * 100) : 0);
</script>

<div class="scrub">
	<div class="track">
		<span class="fill" style:width="{pct(shown)}%"></span>
		{#each marks as m, i (i)}
			{#if m > 0 && m < max}<span class="mark" style:left="{pct(m)}%"></span>{/if}
		{/each}
		<input
			type="range"
			min="0"
			max={max || 1}
			step="1"
			value={shown}
			aria-label="Position"
			aria-valuetext="{formatClock(shown)} of {formatClock(max)}"
			oninput={(e) => (drag = Number(e.currentTarget.value))}
			onchange={(e) => {
				onseek(Number(e.currentTarget.value));
				drag = null;
			}}
		/>
	</div>
	<div class="times">
		<span>{formatClock(shown)}</span>
		<span>-{formatClock(Math.max(0, max - shown) / (rate || 1))}</span>
	</div>
</div>

<style>
	.scrub {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.track {
		position: relative;
		height: 24px;
		display: flex;
		align-items: center;
	}
	.track::before {
		content: '';
		position: absolute;
		inset: 10px 0;
		border-radius: var(--pill);
		background: var(--progress-track);
	}
	.fill {
		position: absolute;
		left: 0;
		top: 10px;
		height: 4px;
		border-radius: var(--pill);
		background: var(--action);
		pointer-events: none;
	}
	.mark {
		position: absolute;
		top: 9px;
		width: 2px;
		height: 6px;
		background: var(--bg);
		pointer-events: none;
	}
	input {
		position: relative;
		width: 100%;
		height: 24px;
		margin: 0;
		appearance: none;
		background: transparent;
		cursor: pointer;
	}
	input::-webkit-slider-thumb {
		appearance: none;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: var(--text-hi);
	}
	input::-moz-range-thumb {
		width: 14px;
		height: 14px;
		border: 0;
		border-radius: 50%;
		background: var(--text-hi);
	}
	.times {
		display: flex;
		justify-content: space-between;
		font-size: var(--fs-xs);
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
</style>
