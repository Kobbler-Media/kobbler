<script lang="ts" module>
	const HINTED = 'kobbler-player-drag-hint';
</script>

<script lang="ts">
	import Sun from '@lucide/svelte/icons/sun';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import { onDestroy, onMount } from 'svelte';
	import { tapAction, tapZone, type Tap, type TapZone } from '../doubleTap.js';
	import {
		CHANNEL_SWIPE,
		dragged,
		pressAt,
		slidTo,
		wayOf,
		type Press,
		type Way
	} from '../gesture.js';
	import { prefs } from '../prefs.svelte.js';
	import type { ThumbnailEntry } from '../thumbnails.js';
	import { formatClock } from '../timeline.js';
	import { useLayout } from './layout.svelte.js';
	import Thumb from './Thumb.svelte';

	/** The picture itself. A click plays and pauses; so does a finger in the middle, which
	 *  also drags. */
	let {
		playing,
		controls,
		canSeek,
		slide,
		brightness = $bindable(),
		oncontrols,
		ontoggle,
		onseekby,
		onchannel,
		onpress
	}: {
		playing: boolean;
		controls: boolean;
		canSeek: boolean;
		/** Set where dragging sideways moves through the video. */
		slide: {
			position: number;
			duration: number;
			thumbAt: (t: number) => ThumbnailEntry | null;
			seek: (t: number) => void;
		} | null;
		brightness: number;
		oncontrols: (show: boolean) => void;
		ontoggle: () => void;
		onseekby: (seconds: number) => void;
		/** Set where dragging sideways changes channel. */
		onchannel: ((delta: number) => void) | null;
		/** True when a press only closed something that was open. */
		onpress: () => boolean;
	} = $props();

	const layout = useLayout();
	const DARKEST = 0.2;

	let press: Press | null = null;
	let way: Way | null = null;
	let level = 0;
	let origin = 0;
	let spent = false;
	let meter = $state<'brightness' | 'volume' | null>(null);
	let slidTime = $state<number | null>(null);
	let slidFrom = $state(0);
	let hint = $state(false);
	let meterTimer: ReturnType<typeof setTimeout> | undefined;
	let hintTimer: ReturnType<typeof setTimeout> | undefined;

	let lastTap: (Tap & { shown: boolean; toggled: boolean }) | null = null;
	let burst = $state<{ zone: TapZone; seconds: number } | null>(null);
	let burstTimer: ReturnType<typeof setTimeout> | undefined;

	const levels = $derived(
		hint ? (['brightness', 'volume'] as const) : meter ? ([meter] as const) : []
	);
	const thumb = $derived(slidTime === null ? null : slide?.thumbAt(slidTime));

	onMount(() => {
		if (!layout.touch || localStorage.getItem(HINTED)) return;
		localStorage.setItem(HINTED, '1');
		hint = true;
		hintTimer = setTimeout(() => (hint = false), 4000);
	});
	onDestroy(() => {
		clearTimeout(meterTimer);
		clearTimeout(hintTimer);
		clearTimeout(burstTimer);
	});

	function down(e: PointerEvent) {
		hint = false;
		spent = onpress();
		way = null;
		press =
			spent || e.pointerType === 'mouse' || controls
				? null
				: pressAt(e.offsetX, e.offsetY, layout.width, layout.height);
	}

	function move(e: PointerEvent) {
		if (!press) return;
		if (!way) {
			way = wayOf(press, e.offsetX, e.offsetY);
			if (!way) return;
			(e.currentTarget as Element).setPointerCapture(e.pointerId);
			level = way === 'brightness' ? brightness : prefs.volume;
			origin = slidFrom = slide?.position ?? 0;
		}
		if (way === 'across') {
			if (slide) slidTime = slidTo(origin, press, e.offsetX, slide.duration);
			return;
		}
		if (way === 'nothing') return;
		clearTimeout(meterTimer);
		meter = way;
		if (way === 'brightness') brightness = dragged(level, press, e.offsetY, DARKEST);
		else prefs.setVolume(dragged(level, press, e.offsetY));
	}

	function up(e: PointerEvent) {
		const p = press;
		const went = way;
		press = null;
		way = null;
		if (spent) return;
		if (went) {
			meterTimer = setTimeout(() => (meter = null), 500);
			if (went === 'across' && slidTime !== null) slide?.seek(slidTime);
			else if (went === 'across' && p && Math.abs(e.offsetX - p.x) > CHANNEL_SWIPE)
				onchannel?.(e.offsetX < p.x ? 1 : -1);
			slidTime = null;
			return;
		}
		if (e.pointerType === 'mouse') return ontoggle();
		tap(tapZone(e.offsetX, layout.width), e.timeStamp);
	}

	/** Acts at once and takes it back when a second tap turns the pair into a seek, so one tap
	 *  never waits. */
	function tap(zone: TapZone, at: number) {
		const prev = lastTap;
		const action = tapAction(prev, { zone, at }, { playing, controls, canSeek });
		if (action === 'nothing') {
			lastTap = null;
			return;
		}
		if (action === 'seek') {
			lastTap = { zone, at, shown: prev!.shown, toggled: false };
			if (prev!.toggled) ontoggle();
			oncontrols(prev!.shown);
			onseekby(zone === 'back' ? -10 : 10);
			burst = { zone, seconds: (burst?.zone === zone ? burst.seconds : 0) + 10 };
			clearTimeout(burstTimer);
			burstTimer = setTimeout(() => (burst = null), 700);
			return;
		}
		lastTap = { zone, at, shown: controls, toggled: action === 'toggle' };
		if (action === 'toggle') ontoggle();
		oncontrols(action !== 'hide');
	}

	function cancel() {
		press = null;
		way = null;
		slidTime = null;
		meter = null;
	}
</script>

<!-- The picture itself; keyboard users have Space. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="surface"
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={cancel}
></div>

{#each levels as kind (kind)}
	{const v = $derived(kind === 'brightness' ? brightness : prefs.volume)}
	<div class={['meter', kind]} aria-hidden="true">
		{#if kind === 'brightness'}<Sun size={20} />{:else}<Volume2 size={20} />{/if}
		<span><i style:height="{v * 100}%"></i></span>
		{Math.round(v * 100)}
	</div>
{/each}
{#if hint}<p class="hint">Drag up or down on either side</p>{/if}

{#if slidTime !== null && slide}
	{const by = $derived(Math.round(slidTime - slidFrom))}
	<div class="slid">
		{#if thumb}<span class="shot"><Thumb entry={thumb} /></span>{/if}
		{formatClock(slidTime)} <small>{by < 0 ? '−' : '+'}{formatClock(Math.abs(by))}</small>
	</div>
	<div class="line"><i style:width="{(slidTime / slide.duration) * 100}%"></i></div>
{/if}

{#if burst}
	<div class={['burst', burst.zone]} aria-hidden="true">
		{burst.zone === 'back' ? '−' : '+'}{burst.seconds} s
	</div>
{/if}

<style>
	.surface {
		position: absolute;
		inset: 0;
		z-index: 1;
		touch-action: none;
	}
	.meter {
		position: absolute;
		top: 50%;
		z-index: 4;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		width: 54px;
		height: 210px;
		padding: 14px 0;
		transform: translateY(-50%);
		border-radius: 27px;
		background: rgb(27 24 18 / 0.9);
		font-size: 13px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		pointer-events: none;
	}
	.brightness {
		left: calc(var(--left) + 84px);
	}
	.volume {
		right: calc(var(--right) + 84px);
	}
	.meter span {
		position: relative;
		flex: 1;
		width: 6px;
		overflow: hidden;
		border-radius: 3px;
		background: rgb(255 255 255 / 0.18);
	}
	.meter i {
		position: absolute;
		inset: auto 0 0;
		background: var(--text-hi);
	}
	.hint {
		position: absolute;
		bottom: 26px;
		left: 50%;
		z-index: 4;
		padding: 8px 16px;
		transform: translateX(-50%);
		border-radius: var(--pill);
		background: #1b1812;
		font-weight: 600;
		white-space: nowrap;
		pointer-events: none;
	}
	.slid {
		position: absolute;
		bottom: 56px;
		left: 50%;
		z-index: 4;
		transform: translateX(-50%);
		font: 650 20px var(--font-display);
		font-variant-numeric: tabular-nums;
		text-align: center;
		text-shadow: 0 1px 4px black;
		pointer-events: none;
	}
	.shot {
		display: block;
		width: 210px;
		overflow: hidden;
		margin-bottom: 6px;
		border-radius: 10px;
		outline: 2px solid var(--text-hi);
	}
	.slid small {
		color: var(--text-md);
		font-size: 15px;
		font-weight: 600;
	}
	.line {
		position: absolute;
		right: var(--right);
		bottom: 32px;
		left: var(--left);
		z-index: 4;
		height: 6px;
		overflow: hidden;
		border-radius: 3px;
		background: rgb(255 255 255 / 0.25);
		pointer-events: none;
	}
	.line i {
		display: block;
		height: 100%;
		background: var(--action);
	}
	.burst {
		position: absolute;
		top: 50%;
		z-index: 4;
		padding: 10px 16px;
		transform: translateY(-50%);
		border-radius: var(--r3);
		background: rgb(27 24 18 / 0.8);
		font-size: var(--fs-lg);
		font-weight: 600;
		pointer-events: none;
	}
	.burst.back {
		left: 14%;
	}
	.burst.forward {
		right: 14%;
	}
</style>
