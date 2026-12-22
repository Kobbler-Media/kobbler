<script lang="ts">
	import type { SkipSegment } from '#lib/api/types.js';
	import { SEGMENT_LABELS } from './segments.js';
	import { findThumbnailAtTime, parseVttThumbnails, type ThumbnailEntry } from './thumbnails.js';
	import { pollThumbnailsVtt } from './thumbnailPoll.js';
	import { Scrub, fill, formatClock, sectionAt, timeAtFraction, type Section } from './timeline.js';

	interface Props {
		position: number;
		duration: number;
		bufferedEnd: number;
		sections: Section[];
		segments: SkipSegment[];
		/** Skip points are being fixed: draw them as boldly as the bar itself. */
		editing?: boolean;
		thumbnailsUrl: string | null;
		onSeek: (t: number) => void;
		onActive?: (active: boolean) => void;
	}

	let {
		position,
		duration,
		bufferedEnd,
		sections,
		segments,
		editing = false,
		thumbnailsUrl,
		onSeek,
		onActive
	}: Props = $props();

	let track = $state<HTMLDivElement>();
	let hoverX = $state<number | null>(null);
	let tick = $state(0);
	const scrub = new Scrub((t) => onSeek(t));
	const shown = $derived.by(() => {
		void tick;
		return scrub.shown(position);
	});
	const dragging = $derived.by(() => {
		void tick;
		return scrub.value !== null;
	});

	let thumbs = $state<ThumbnailEntry[]>([]);
	$effect(() => {
		const url = thumbnailsUrl;
		thumbs = [];
		if (!url) return;
		return pollThumbnailsVtt(url, (vtt) => (thumbs = parseVttThumbnails(vtt, url)));
	});

	function timeAt(clientX: number): number {
		const r = track?.getBoundingClientRect();
		if (!r || r.width <= 0) return 0;
		return timeAtFraction((clientX - r.left) / r.width, duration);
	}

	const tipTime = $derived(dragging ? shown : hoverX !== null ? timeAt(hoverX) : null);
	const tipSection = $derived(tipTime === null ? null : sectionAt(sections, tipTime));
	const tipThumb = $derived(tipTime === null ? null : findThumbnailAtTime(thumbs, tipTime));
	const pct = (t: number) => (duration > 0 ? Math.min(100, Math.max(0, (t / duration) * 100)) : 0);
	const marks = $derived(segments.filter((s) => s.end_seconds > s.start_seconds));

	function down(e: PointerEvent) {
		if (duration <= 0 || e.button > 0) return;
		track?.setPointerCapture(e.pointerId);
		scrub.start(timeAt(e.clientX));
		tick++;
		onActive?.(true);
	}
	function move(e: PointerEvent) {
		hoverX = e.clientX;
		if (scrub.value === null) return;
		scrub.move(timeAt(e.clientX));
		tick++;
	}
	function up() {
		scrub.end();
		tick++;
		onActive?.(false);
	}
	function cancel() {
		scrub.cancel();
		tick++;
		onActive?.(false);
	}
	function key(e: KeyboardEvent) {
		const step = e.shiftKey ? 60 : 10;
		const to =
			e.key === 'ArrowLeft'
				? shown - step
				: e.key === 'ArrowRight'
					? shown + step
					: e.key === 'Home'
						? 0
						: e.key === 'End'
							? duration
							: null;
		if (to === null) return;
		e.preventDefault();
		e.stopPropagation();
		onSeek(Math.max(0, Math.min(duration, to)));
	}
</script>

<div class="scrubber">
	<span class="time">{formatClock(shown)}</span>
	<div
		class={['track', { editing }]}
		bind:this={track}
		role="slider"
		tabindex="0"
		aria-label="Seek"
		aria-valuemin={0}
		aria-valuemax={Math.round(duration)}
		aria-valuenow={Math.round(shown)}
		aria-valuetext={formatClock(shown)}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={cancel}
		onpointerleave={() => (hoverX = null)}
		onkeydown={key}
	>
		{#each sections as s (s.start)}
			<div
				class="section"
				style:left="{s.left}%"
				style:width="{s.width}%"
				title={s.title ?? undefined}
			>
				<div class="buffered" style:width="{fill(s, bufferedEnd)}%"></div>
				<div class="played" style:width="{fill(s, shown)}%"></div>
			</div>
		{/each}
		{#each marks as m (m.segment_type + m.start_seconds)}
			<div
				class={['mark', { ad: m.segment_type === 'ad_break' }]}
				style:left="{pct(m.start_seconds)}%"
				style:width="{pct(m.end_seconds) - pct(m.start_seconds)}%"
				title={SEGMENT_LABELS[m.segment_type]}
			></div>
		{/each}
		<div class={['thumb', { dragging }]} style:left="{pct(shown)}%"></div>
		{#if tipTime !== null}
			<div class="hover-line" style:left="{pct(tipTime)}%"></div>
			<div class="tip" style:left="clamp(96px, {pct(tipTime)}%, calc(100% - 96px))">
				{#if tipThumb}
					<div class="frame">
						<div
							class="sprite"
							style:width="{tipThumb.w}px"
							style:height="{tipThumb.h}px"
							style:background-image="url('{tipThumb.url}')"
							style:background-position="-{tipThumb.x}px -{tipThumb.y}px"
							style:transform="scale({192 / tipThumb.w})"
						></div>
					</div>
				{/if}
				<div class="tip-text">
					<b>{formatClock(tipTime)}</b>{#if tipSection?.title}<span>
							{` · ${tipSection.title}`}
						</span>{/if}
				</div>
			</div>
		{/if}
	</div>
	<span class="time">−{formatClock(Math.max(0, duration - shown))}</span>
</div>

<style>
	.scrubber {
		display: flex;
		align-items: center;
		gap: 14px;
		font-variant-numeric: tabular-nums;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.time {
		min-width: 48px;
		text-align: center;
	}
	.track {
		position: relative;
		flex: 1;
		height: 24px;
		cursor: pointer;
		touch-action: none;
		border-radius: var(--r1);
	}
	.section,
	.mark {
		position: absolute;
		top: 9px;
		height: 6px;
	}
	.section {
		background: color-mix(in srgb, var(--text-hi) 22%, transparent);
		border-radius: 2px;
		overflow: hidden;
		/* the gap that splits chapters */
		border-left: 2px solid transparent;
		background-clip: padding-box;
	}
	.section:first-child {
		border-left: 0;
	}
	.buffered,
	.played {
		position: absolute;
		inset: 0 auto 0 0;
	}
	.buffered {
		background: color-mix(in srgb, var(--text-hi) 28%, transparent);
	}
	.played {
		background: var(--action);
	}
	.mark {
		top: 5px;
		height: 3px;
		background: color-mix(in srgb, var(--text-hi) 55%, transparent);
		border-radius: 2px;
		pointer-events: none;
	}
	.mark.ad {
		background: var(--err);
	}
	.track.editing .mark {
		top: 2px;
		height: 6px;
		background: var(--warn);
	}
	.track.editing .mark.ad {
		background: var(--err);
	}
	.track:hover .section,
	.track:focus-visible .section {
		top: 8px;
		height: 8px;
	}
	.thumb {
		position: absolute;
		top: 50%;
		width: 16px;
		height: 16px;
		margin: -8px 0 0 -8px;
		border-radius: 50%;
		background: var(--text-hi);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--action) 35%, transparent);
		pointer-events: none;
		transition: transform 0.1s;
	}
	.thumb.dragging {
		transform: scale(1.25);
	}
	.hover-line {
		position: absolute;
		top: 4px;
		bottom: 4px;
		width: 2px;
		background: var(--text-hi);
		opacity: 0.8;
		pointer-events: none;
	}
	.tip {
		position: absolute;
		bottom: 30px;
		width: 192px;
		transform: translateX(-50%);
		pointer-events: none;
		text-align: center;
		color: var(--text-hi);
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
	}
	.frame {
		width: 192px;
		height: 108px;
		border-radius: var(--r1);
		overflow: hidden;
		outline: 2px solid var(--text-hi);
		box-shadow: var(--shadow-lift);
		background: var(--bg);
	}
	.sprite {
		transform-origin: 0 0;
	}
	.tip-text {
		margin-top: 6px;
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.tip-text b {
		font-weight: 600;
	}
	@media (max-width: 700px) {
		.scrubber {
			gap: 8px;
		}
		.time {
			min-width: 40px;
			font-size: var(--fs-xs);
		}
	}
</style>
