<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { clock, type Window } from './guide.js';
	import { rulerMarks, rulerTime, rulerX, snapToNow } from './ruler.js';

	/** Drag it to move every channel to a time. The mark in the middle is the time chosen. */
	let {
		at,
		now,
		span,
		onmove
	}: {
		/** Null for now. */
		at: number | null;
		now: number;
		span: Window;
		onmove: (at: number | null) => void;
	} = $props();

	const HALF_HOUR = 1_800_000;
	const DAY = 86_400_000;
	let rule = $state<HTMLDivElement>();
	let width = $state(0);
	let frame = 0;
	let drag: { x: number; left: number } | null = null;

	const seen = $derived(rulerTime(width / 2 + 160, 0));
	const middle = $derived(at ?? now);
	const marks = $derived(
		rulerMarks({
			from: Math.max(span.from, middle - seen),
			to: Math.min(span.to + 1, middle + seen)
		})
	);

	function read() {
		frame = 0;
		if (!rule) return;
		const next = snapToNow(rulerTime(rule.scrollLeft, span.from), now);
		if (next !== at) onmove(next);
	}
	const onscroll = () => (frame ||= requestAnimationFrame(read));

	export function go(t: number) {
		// A glide across days would call at every hour on the way.
		const far = Math.abs(t - middle) > DAY;
		rule?.scrollTo({ left: rulerX(t, span.from), behavior: far ? 'instant' : 'smooth' });
	}

	// Resting on now follows the clock; the first layout has to put it there.
	$effect(() => {
		void width;
		void now;
		untrack(() => {
			if (rule && !frame && !drag) rule.scrollLeft = rulerX(middle, span.from);
		});
	});
	onDestroy(() => cancelAnimationFrame(frame));

	function onkeydown(e: KeyboardEvent) {
		const step = { ArrowRight: 1, ArrowLeft: -1, PageDown: 6, PageUp: -6 }[e.key];
		if (e.key === 'Home') go(now);
		else if (step) go(Math.min(span.to, Math.max(span.from, middle + step * HALF_HOUR)));
		else return;
		e.preventDefault();
	}
	function ondown(e: PointerEvent) {
		if (e.pointerType !== 'mouse' || !rule) return;
		drag = { x: e.clientX, left: rule.scrollLeft };
		rule.setPointerCapture(e.pointerId);
	}
	function onpointermove(e: PointerEvent) {
		if (drag && rule) rule.scrollLeft = drag.left + drag.x - e.clientX;
	}
</script>

<div class="scrub">
	<div
		class="rule"
		bind:this={rule}
		bind:clientWidth={width}
		{onscroll}
		{onkeydown}
		onpointerdown={ondown}
		{onpointermove}
		onpointerup={() => (drag = null)}
		onpointercancel={() => (drag = null)}
		role="slider"
		tabindex="0"
		aria-label="Time"
		aria-valuemin={span.from}
		aria-valuemax={span.to}
		aria-valuenow={middle}
		aria-valuetext={at === null ? 'Now' : clock(at)}
	>
		<div style:width="{width + rulerX(span.to, span.from)}px">
			{#each marks as m (m.t)}
				<i class={{ hour: m.hour }} style:left="{width / 2 + rulerX(m.t, span.from)}px"></i>
				{#if m.hour}
					<span style:left="{width / 2 + rulerX(m.t, span.from)}px">{clock(m.t)}</span>
				{/if}
			{/each}
		</div>
	</div>
</div>

<style>
	.scrub {
		position: relative;
		height: 54px;
	}
	.scrub::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: 6px;
		width: 3px;
		height: 24px;
		margin-left: -1px;
		border-radius: 2px;
		background: var(--acc-live);
		pointer-events: none;
	}
	.rule {
		height: 100%;
		overflow-x: auto;
		overflow-y: hidden;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
		touch-action: pan-x;
		cursor: grab;
		user-select: none;
	}
	.rule > div {
		position: relative;
		height: 100%;
		contain: strict;
	}
	i {
		position: absolute;
		bottom: 10px;
		width: 1px;
		height: 8px;
		background: var(--elev3);
	}
	i.hour {
		height: 14px;
		background: var(--text-lo);
	}
	.rule span {
		position: absolute;
		top: 6px;
		transform: translateX(-50%);
		color: var(--text-md);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
</style>
