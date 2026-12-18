<script lang="ts">
	import ChannelLogo from './ChannelLogo.svelte';
	import {
		airState,
		clock,
		offsetOf,
		place,
		progress,
		ticks,
		type GuideChannel,
		type GuideProgramme,
		type GuideRow,
		type Window
	} from './guide.js';

	let {
		rows,
		window: w,
		now,
		pxPerMin = 5,
		selectedId = null,
		channelHref,
		onselect
	}: {
		rows: GuideRow[];
		window: Window;
		now: number;
		pxPerMin?: number;
		selectedId?: string | null;
		channelHref?: (c: GuideChannel) => string | undefined;
		onselect: (p: GuideProgramme, c: GuideChannel) => void;
	} = $props();

	let scroller = $state<HTMLDivElement>();
	let scrollX = $state(0);
	const trackW = $derived(((w.to - w.from) / 60_000) * pxPerMin);
	const nowX = $derived(offsetOf(now, w, pxPerMin));
	const marks = $derived(ticks(w));

	// Each new window opens with "now" near the left edge instead of at minute zero.
	$effect(() => {
		void w.from;
		const x = offsetOf(Date.now(), w, pxPerMin);
		if (scroller) scroller.scrollLeft = x == null ? 0 : Math.max(0, x - 90);
	});

	let frame = 0;
	function onscroll() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => (scrollX = scroller?.scrollLeft ?? 0));
	}
</script>

<div
	class="grid"
	bind:this={scroller}
	{onscroll}
	style:--track-w="{trackW}px"
	role="grid"
	aria-label="Programme guide"
	aria-rowcount={rows.length}
>
	<div class="corner" aria-hidden="true"></div>
	<div class="head" role="row">
		{#each marks as t (t)}
			<span class="tick" style:left="{offsetOf(t, w, pxPerMin)}px">{clock(t)}</span>
		{/each}
		{#if nowX != null}<span class="now-tag" style:left="{nowX}px">Now</span>{/if}
	</div>
	{#each rows as row (row.channel.id)}
		{@const href = channelHref?.(row.channel)}
		<svelte:element this={href ? 'a' : 'div'} {href} class="ch" role="rowheader">
			<span class="logo">
				<ChannelLogo name={row.channel.name} logo={row.channel.logo} size={30} />
			</span>
			<span class="ch-text">
				{#if row.channel.number != null}<span class="num">{row.channel.number}</span>{/if}
				<span class="ch-name">{row.channel.name}</span>
			</span>
		</svelte:element>
		<div class="track" role="row">
			{#each row.programmes as p (p.id)}
				{@const pos = place(p, w, pxPerMin)}
				{#if pos}
					{@const air = airState(p, now)}
					<button
						class="prog {air}"
						class:sel={selectedId === p.id}
						style:left="{pos.left}px"
						style:width="{pos.width}px"
						style:padding-left="{Math.min(
							Math.max(0, scrollX - pos.left),
							Math.max(0, pos.width - 80)
						) + 10}px"
						role="gridcell"
						aria-label="{p.title}, {clock(p.start)} to {clock(p.end)} on {row.channel
							.name}{p.recording ? ', set to record' : ''}"
						onclick={() => onselect(p, row.channel)}
					>
						<span class="t">
							{#if p.recording}<span class="rec" title="Set to record"></span>{/if}{p.title}
						</span>
						<span class="m">{clock(p.start)}{p.subtitle ? ` · ${p.subtitle}` : ''}</span>
						{#if air === 'live'}<span class="bar">
								<span style:width="{progress(p, now)}%"></span>
							</span>{/if}
					</button>
				{/if}
			{/each}
			{#if nowX != null}<span class="now-line" style:left="{nowX}px" aria-hidden="true"></span>{/if}
		</div>
	{/each}
</div>

<style>
	.grid {
		--ch-w: clamp(76px, 18vw, 220px);
		--row-h: 72px;
		display: grid;
		grid-template-columns: var(--ch-w) var(--track-w);
		grid-auto-rows: var(--row-h);
		grid-template-rows: 40px;
		overflow: auto;
		max-height: calc(100dvh - 240px);
		min-height: 320px;
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		background: var(--elev1);
		overscroll-behavior-x: contain;
	}
	.corner,
	.head {
		position: sticky;
		top: 0;
		z-index: 3;
		background: var(--elev2);
		border-bottom: 1px solid var(--line-soft);
	}
	.corner {
		left: 0;
		z-index: 4;
	}
	.head {
		position: sticky;
	}
	.tick {
		position: absolute;
		top: 0;
		height: 40px;
		display: flex;
		align-items: center;
		padding-left: 8px;
		border-left: 1px solid var(--line-soft);
		font-size: var(--fs-xs);
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.now-tag {
		position: absolute;
		top: 8px;
		transform: translateX(-50%);
		padding: 2px 8px;
		border-radius: var(--pill);
		background: var(--acc-live);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
	.ch {
		position: sticky;
		left: 0;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 10px;
		background: var(--elev1);
		border-bottom: 1px solid var(--line-soft);
		border-right: 1px solid var(--line-soft);
		min-width: 0;
		overflow: hidden;
	}
	.logo {
		display: contents;
	}
	a.ch:hover .ch-name {
		color: var(--action);
	}
	.ch-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.num {
		font-size: var(--fs-xs);
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.ch-name {
		font-weight: 600;
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.track {
		position: relative;
		border-bottom: 1px solid var(--line-soft);
	}
	.prog {
		position: absolute;
		top: 4px;
		bottom: 4px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 2px;
		padding: 0 10px;
		border-radius: var(--r1);
		background: var(--elev2);
		border: 1px solid transparent;
		text-align: left;
		overflow: hidden;
		min-width: 0;
		transition: background 0.15s;
	}
	.prog:hover {
		background: var(--elev3);
	}
	.prog.live {
		background: color-mix(in srgb, var(--acc-live) 18%, var(--elev2));
	}
	.prog.past {
		opacity: 0.6;
	}
	.prog.sel {
		border-color: var(--action);
	}
	.t,
	.m {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.t {
		font-weight: 600;
		font-size: var(--fs-sm);
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.m {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.rec {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--err);
		flex: none;
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 3px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
	/* A phone can't spare logo and name side by side, so the column keeps the number and
	   a two-line name, which identify a channel better than a placeholder logo. */
	@media (max-width: 599px) {
		.grid {
			--ch-w: 96px;
		}
		.ch {
			padding: 0 8px;
		}
		.logo {
			display: none;
		}
		.ch-name {
			white-space: normal;
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			overflow-wrap: anywhere;
		}
	}
	.now-line {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		margin-left: -1px;
		background: var(--acc-live);
		pointer-events: none;
	}
</style>
