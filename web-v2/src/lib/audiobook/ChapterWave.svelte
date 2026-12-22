<script lang="ts">
	import { bars, timeAt, type Peaks } from './peaks.js';
	import { formatClock } from './timeline.js';

	let {
		peaks,
		at,
		duration,
		label,
		onpick
	}: {
		peaks: Peaks;
		/** The marker, in seconds into the file; the window centres on it. */
		at: number;
		duration: number;
		label: string;
		onpick: (seconds: number) => void;
	} = $props();

	const SPAN = 20;
	const N = 80;
	const from = $derived(at - SPAN / 2);
	const levels = $derived(bars(peaks, from, SPAN, N));
	let hover = $state<number | null>(null);

	const fracOf = (e: MouseEvent) => {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		return (e.clientX - r.left) / r.width;
	};

	function click(e: MouseEvent) {
		// Enter or Space on the button: arrows do the moving from the keyboard.
		if (e.detail === 0) return;
		onpick(timeAt(from, SPAN, fracOf(e), duration));
	}

	function key(e: KeyboardEvent) {
		const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
		if (!step) return;
		e.preventDefault();
		onpick(timeAt(at + step * (e.shiftKey ? 2 : 0.2), 0, 0, duration));
	}
</script>

<div>
	<button
		class="wave"
		aria-label="{label}: {formatClock(
			at
		)}. Click the waveform where it should start, or use the arrow keys."
		onclick={click}
		onkeydown={key}
		onmousemove={(e) => (hover = fracOf(e))}
		onmouseleave={() => (hover = null)}
	>
		<svg viewBox="0 0 {N} 40" preserveAspectRatio="none" aria-hidden="true">
			{#each levels as v, i (i)}
				{#if v !== null}
					{const h = $derived(Math.max(1, v * 38))}
					<rect class={{ after: i >= N / 2 }} x={i + 0.15} y={20 - h / 2} width="0.7" height={h} />
				{/if}
			{/each}
			{#if hover !== null}<line class="ghost" x1={hover * N} x2={hover * N} y1="0" y2="40" />{/if}
			<line class="mark" x1={N / 2} x2={N / 2} y1="0" y2="40" />
		</svg>
	</button>
	<div class="scale" aria-hidden="true">
		<span>{formatClock(Math.max(0, from))}</span>
		<span>{formatClock(Math.min(duration, from + SPAN))}</span>
	</div>
</div>

<style>
	.wave {
		display: block;
		width: 100%;
		height: 44px;
		padding: 0;
		border-radius: var(--r1);
		background: var(--elev1);
		cursor: crosshair;
		overflow: hidden;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	rect {
		fill: var(--text-xlo);
	}
	rect.after {
		fill: var(--text-md);
	}
	line {
		vector-effect: non-scaling-stroke;
		stroke-width: 2;
	}
	.mark {
		stroke: var(--action);
	}
	.ghost {
		stroke: var(--text-hi);
		stroke-dasharray: 3 3;
		stroke-width: 1;
	}
	.scale {
		display: flex;
		justify-content: space-between;
		margin-top: 2px;
		font-size: var(--fs-xs);
		color: var(--text-xlo);
		font-variant-numeric: tabular-nums;
	}
</style>
