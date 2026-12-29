<script lang="ts">
	import { findThumbnailAtTime, type ThumbnailEntry } from '../thumbnails.js';
	import { formatClock } from '../timeline.js';
	import Thumb from '../ui/Thumb.svelte';
	import { exactClock, type Span } from './draft.js';
	import type { Edge, View } from './edges.js';

	/** One part of the video with a handle at each end, over pictures of what is there. */
	let {
		spans,
		span,
		edge,
		view,
		label,
		position,
		duration,
		thumbs,
		onedge,
		ondrag,
		onseek
	}: {
		spans: Span[];
		span: Span;
		edge: Edge;
		view: View;
		label: string;
		position: number;
		duration: number;
		thumbs: ThumbnailEntry[];
		onedge: (edge: Edge) => void;
		/** `done` when the handle is let go. */
		ondrag: (edge: Edge, to: number, done: boolean) => void;
		onseek: (t: number) => void;
	} = $props();

	let strip = $state<HTMLElement>();
	let width = $state(0);
	let grip: { edge: Edge; off: number; at: number } | null = null;
	const count = $derived(Math.max(4, Math.round(width / 100)));
	const frames = $derived(
		Array.from({ length: count }, (_, i) =>
			findThumbnailAtTime(thumbs, view.from + ((i + 0.5) * (view.to - view.from)) / count)
		)
	);
	const pct = (t: number) =>
		Math.min(100, Math.max(0, ((t - view.from) / (view.to - view.from)) * 100));
	const whole = (t: number) => (duration > 0 ? (t / duration) * 100 : 0);

	function timeAt(x: number): number {
		const r = strip!.getBoundingClientRect();
		return view.from + ((x - r.left) / r.width) * (view.to - view.from);
	}
	function grab(e: PointerEvent, which: Edge) {
		e.preventDefault();
		e.stopPropagation();
		const handle = e.currentTarget as HTMLElement;
		handle.setPointerCapture(e.pointerId);
		handle.focus({ preventScroll: true });
		const r = handle.getBoundingClientRect();
		grip = { edge: which, off: e.clientX - (r.left + r.width / 2), at: span[which] };
		onedge(which);
	}
	function pull(e: PointerEvent) {
		if (!grip) return;
		grip.at = timeAt(e.clientX - grip.off);
		ondrag(grip.edge, grip.at, false);
	}
	function drop() {
		if (grip) ondrag(grip.edge, grip.at, true);
		grip = null;
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="strip"
	bind:this={strip}
	bind:clientWidth={width}
	onclick={(e) => e.target === e.currentTarget && onseek(timeAt(e.clientX))}
>
	<div class="frames">
		{#each frames as f, i (i)}<span>
				{#if f}<Thumb entry={f} />{/if}
			</span>{/each}
	</div>
	<i class="dim" style:left="0" style:width="{pct(span.start)}%"></i>
	<i class="dim" style:left="{pct(span.end)}%" style:right="0"></i>
	<i class="part" style:left="{pct(span.start)}%" style:width="{pct(span.end) - pct(span.start)}%"
	></i>
	{#each ['start', 'end'] as const as which (which)}
		<button
			class={['handle', { on: which === edge }]}
			style:left="{pct(span[which])}%"
			role="slider"
			aria-label="{which === 'start' ? 'Start' : 'End'} of {label.toLowerCase()}"
			aria-valuemin={0}
			aria-valuemax={Math.round(duration)}
			aria-valuenow={Math.round(span[which])}
			aria-valuetext={exactClock(span[which])}
			onfocus={() => onedge(which)}
			onpointerdown={(e) => grab(e, which)}
			onpointermove={pull}
			onpointerup={drop}
			onpointercancel={drop}
		>
			{#if which === edge}<span>{exactClock(span[which])}</span>{/if}
		</button>
	{/each}
	{#if position > view.from && position < view.to && position !== span.start && position !== span.end}
		<i class="head" style:left="{pct(position)}%"></i>
	{/if}
</div>
<div class="map">
	<span>0:00</span>
	<div>
		{#each spans as s (s.key)}
			<i style:left="{whole(s.start)}%" style:width="{Math.max(0.4, whole(s.end - s.start))}%"></i>
		{/each}
		<u style:left="{whole(view.from)}%" style:width="{Math.max(1.5, whole(view.to - view.from))}%"
		></u>
	</div>
	<span>{formatClock(duration)}</span>
</div>

<style>
	.strip {
		position: relative;
		height: 72px;
		border-radius: 10px;
		cursor: pointer;
		touch-action: none;
	}
	.frames {
		display: flex;
		height: 100%;
		overflow: hidden;
		border-radius: 10px;
		pointer-events: none;
	}
	.frames > span {
		display: grid;
		flex: 1;
		align-items: center;
		min-width: 0;
		overflow: hidden;
		background: #111;
	}
	i,
	u {
		position: absolute;
		pointer-events: none;
	}
	.dim {
		inset-block: 0;
		background: rgb(0 0 0 / 0.67);
	}
	.part {
		inset-block: 0;
		background: color-mix(in srgb, var(--action) 26%, transparent);
		box-shadow:
			inset 0 4px var(--action),
			inset 0 -4px var(--action);
	}
	.handle {
		position: absolute;
		inset-block: -6px;
		width: 44px;
		margin-left: -22px;
		cursor: ew-resize;
		touch-action: none;
	}
	.handle::after {
		position: absolute;
		inset-block: 0;
		left: 15px;
		width: 14px;
		border-radius: 7px;
		background: var(--action);
		content: '';
	}
	.handle.on {
		z-index: 2;
	}
	.handle:focus {
		outline: none;
	}
	.handle.on::after {
		background: var(--text-hi);
		box-shadow: 0 0 0 3px rgb(0 0 0 / 0.67);
	}
	.handle span {
		position: absolute;
		bottom: calc(100% + 4px);
		left: 50%;
		padding: 1px 8px;
		transform: translateX(-50%);
		border-radius: 8px;
		background: var(--text-hi);
		color: #1b1812;
		font-size: 14px;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
	}
	.head {
		inset-block: -4px;
		width: 3px;
		margin-left: -1px;
		background: white;
	}
	.map {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 12px 0;
		color: var(--text-md);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.map > div {
		position: relative;
		flex: 1;
		height: 6px;
		border-radius: 3px;
		background: rgb(255 255 255 / 0.18);
	}
	.map i {
		inset-block: 0;
		border-radius: 2px;
		background: var(--action);
	}
	u {
		top: -4px;
		height: 14px;
		border: 2px solid var(--text-hi);
		border-radius: 4px;
	}
	:global(.phone) .strip {
		height: 56px;
	}
	:global(.phone) .map {
		margin: 9px 0 2px;
	}
</style>
