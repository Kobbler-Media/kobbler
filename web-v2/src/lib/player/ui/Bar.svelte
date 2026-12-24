<script lang="ts" module>
	export interface BarMark {
		start: number;
		end: number;
		kind: 'skip' | 'ad';
	}
	export interface BarTip {
		text: string;
		thumb?: ThumbnailEntry | null;
		art?: string | null;
	}
</script>

<script lang="ts">
	import type { ThumbnailEntry } from '../thumbnails.js';
	import { Scrub } from '../timeline.js';
	import Thumb from './Thumb.svelte';

	/** The bar runs from `start` to `end` in whatever unit it is given: seconds of a video, or the
	 *  clock times of a programme that began before the channel was tuned. */
	interface Props {
		start: number;
		end: number;
		value: number;
		/** Where playing can start from. Null draws a thin line that cannot be pressed. */
		from: number | null;
		/** How far is ready to play. */
		ready: number;
		/** The live edge, marked on the bar. */
		edge?: number | null;
		ticks?: number[];
		marks?: BarMark[];
		/** The stretch of the chapter that is lit. */
		lit?: { start: number; end: number } | null;
		live?: boolean;
		left: string;
		right: string;
		/** One second in the bar's unit. */
		second?: number;
		say: (t: number) => string;
		tip: (t: number) => BarTip;
		onseek: (t: number) => void;
		onactive?: (active: boolean) => void;
		onpoint?: (t: number | null) => void;
	}

	let {
		start,
		end,
		value,
		from,
		ready,
		edge = null,
		ticks = [],
		marks = [],
		lit = null,
		live = false,
		left,
		right,
		second = 1,
		say,
		tip,
		onseek,
		onactive,
		onpoint
	}: Props = $props();

	let track = $state<HTMLDivElement>();
	let hoverX = $state<number | null>(null);
	let tick = $state(0);
	const scrub = new Scrub((t) => onseek(t));
	const last = $derived(edge ?? end);
	const shown = $derived.by(() => {
		void tick;
		return scrub.shown(value);
	});
	const dragging = $derived.by(() => {
		void tick;
		return scrub.value !== null;
	});
	const pct = (t: number) =>
		end > start ? Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100)) : 0;
	const inside = (t: number) => Math.min(last, Math.max(from ?? start, t));

	function timeAt(clientX: number): number {
		const r = track?.getBoundingClientRect();
		if (!r || r.width <= 0) return start;
		return start + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * (end - start);
	}

	const pointed = $derived(
		from === null ? null : dragging ? shown : hoverX !== null ? timeAt(hoverX) : null
	);
	const bubble = $derived(pointed === null ? null : tip(pointed));

	function down(e: PointerEvent) {
		if (from === null || end <= start || e.button > 0) return;
		track?.setPointerCapture(e.pointerId);
		scrub.start(inside(timeAt(e.clientX)));
		tick++;
		onactive?.(true);
	}
	function move(e: PointerEvent) {
		hoverX = e.clientX;
		onpoint?.(timeAt(e.clientX));
		if (scrub.value === null) return;
		scrub.move(inside(timeAt(e.clientX)));
		tick++;
	}
	function release(done: boolean) {
		if (done) scrub.end();
		else scrub.cancel();
		tick++;
		onactive?.(false);
	}
	function leave() {
		hoverX = null;
		onpoint?.(null);
	}
	function key(e: KeyboardEvent) {
		if (from === null) return;
		const by = (e.shiftKey ? 60 : 10) * second;
		const to = { ArrowLeft: shown - by, ArrowRight: shown + by, Home: from, End: last }[e.key];
		if (to === undefined) return;
		e.preventDefault();
		e.stopPropagation();
		onseek(inside(to));
	}
</script>

<div class={['bar', { live, flat: from === null }]}>
	<span class="time">{left}</span>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="track"
		bind:this={track}
		role={from === null ? 'img' : 'slider'}
		tabindex={from === null ? undefined : 0}
		aria-label={from === null ? `${left} to ${right}` : 'Seek'}
		aria-valuemin={from === null ? undefined : 0}
		aria-valuemax={from === null ? undefined : Math.round((end - start) / second)}
		aria-valuenow={from === null ? undefined : Math.round((shown - start) / second)}
		aria-valuetext={from === null ? undefined : say(shown)}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={() => release(true)}
		onpointercancel={() => release(false)}
		onpointerleave={leave}
		onkeydown={key}
	>
		<i class="all"></i>
		{#if from === null}
			<i class="done" style:width="{pct(last)}%"></i>
		{:else}
			<i class="kept" style:left="{pct(from)}%" style:width="{pct(ready) - pct(from)}%"></i>
			<i class="done" style:left="{pct(from)}%" style:width="{pct(shown) - pct(from)}%"></i>
		{/if}
		{#if lit}
			<i class="lit" style:left="{pct(lit.start)}%" style:width="{pct(lit.end) - pct(lit.start)}%"
			></i>
		{/if}
		{#each ticks as t (t)}<i class="tick" style:left="{pct(t)}%"></i>{/each}
		{#each marks as m (m.kind + m.start)}
			<i class={m.kind} style:left="{pct(m.start)}%" style:width="{pct(m.end) - pct(m.start)}%"></i>
		{/each}
		{#if from !== null}
			{#if edge !== null}<i class="edge" style:left="{pct(edge)}%"></i>{/if}
			<i class="knob" style:left="{pct(shown)}%"></i>
		{/if}
		{#if bubble && pointed !== null}
			<span
				class={['tip', { plain: !bubble.thumb && !bubble.art }]}
				style:left="clamp(88px, {pct(pointed)}%, calc(100% - 88px))"
			>
				{#if bubble.thumb}<Thumb entry={bubble.thumb} />
				{:else if bubble.art}<img src={bubble.art} alt="" />{/if}
				<b>{bubble.text}</b>
			</span>
		{/if}
	</div>
	<span class="time">{right}</span>
</div>

<style>
	.bar {
		--fill: var(--action);
		--at: 13px;
		display: flex;
		align-items: center;
		gap: 14px;
		margin: 6px 0;
		color: var(--text-md);
		font-size: 13.5px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.live {
		--fill: var(--acc-live);
	}
	.track {
		position: relative;
		flex: 1;
		min-width: 0;
		height: 32px;
		border-radius: var(--r2);
		cursor: pointer;
		touch-action: none;
	}
	.flat .track {
		cursor: default;
	}
	i {
		position: absolute;
		top: var(--at);
		height: 6px;
		border-radius: 3px;
		pointer-events: none;
	}
	.flat i {
		top: calc(var(--at) + 1px);
		height: 4px;
	}
	.all {
		inset-inline: 0;
		background: color-mix(in srgb, white 18%, transparent);
	}
	.kept {
		background: color-mix(in srgb, white 44%, transparent);
	}
	.done {
		background: var(--fill);
	}
	.lit {
		top: calc(var(--at) - 4px);
		height: 14px;
		background: var(--text-hi);
		transition:
			left 0.14s,
			width 0.14s;
	}
	.tick {
		width: 2px;
		margin-left: -1px;
		border-radius: 0;
		background: rgb(0 0 0 / 0.8);
	}
	.skip {
		top: calc(var(--at) + 9px);
		height: 3px;
		background: var(--action);
		opacity: 0.75;
	}
	.ad {
		border-radius: 0;
		border-inline: 2px solid var(--text-lo);
		background: #1b1812;
	}
	.edge {
		top: calc(var(--at) - 6px);
		width: 3px;
		height: 18px;
		margin-left: -1px;
		background: var(--acc-live);
	}
	.knob {
		top: calc(var(--at) - 5px);
		width: 16px;
		height: 16px;
		margin-left: -8px;
		border-radius: 50%;
		background: var(--text-hi);
	}
	.track:focus-visible .knob {
		box-shadow: 0 0 0 5px color-mix(in srgb, var(--text-hi) 33%, transparent);
	}
	.tip {
		position: absolute;
		bottom: 36px;
		z-index: 3;
		width: 176px;
		overflow: hidden;
		transform: translateX(-50%);
		border-radius: 10px;
		background: var(--elev2);
		color: var(--text-hi);
		text-align: center;
		pointer-events: none;
	}
	.tip img {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		object-fit: cover;
	}
	.tip b {
		display: block;
		overflow: hidden;
		padding: 4px 8px 5px;
		font-weight: 600;
		text-overflow: ellipsis;
	}
	.tip.plain {
		width: max-content;
		max-width: 300px;
	}
	@media (prefers-reduced-motion: reduce) {
		.lit {
			transition: none;
		}
	}
</style>
