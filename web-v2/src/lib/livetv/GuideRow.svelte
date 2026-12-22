<script lang="ts">
	import ChannelLogo from './ChannelLogo.svelte';
	import { channelMark } from './mark.js';
	import { airState, clock, type GuideChannel, type GuideProgramme, type Window } from './guide.js';

	let {
		channel,
		programmes,
		ready,
		window: w,
		origin,
		now,
		pxPerHour,
		offset,
		href,
		focused,
		selectedId,
		onselect
	}: {
		channel: GuideChannel;
		programmes: GuideProgramme[];
		/** This window's programmes have arrived. */
		ready: boolean;
		window: Window;
		/** The time at the start of the track. */
		origin: number;
		now: number;
		pxPerHour: number;
		/** Width of the channel column the track starts after. */
		offset: number;
		href: string;
		focused: boolean;
		selectedId: string | null;
		onselect: (p: GuideProgramme) => void;
	} = $props();

	const HOUR = 3_600_000;
	const cells = $derived(programmes.filter((p) => p.end > w.from && p.start < w.to));
	// Only a cell that can straddle the left edge before the window next moves needs a title that
	// follows the scroll; a sticky layer for every cell is what makes a grid like this stutter.
	const bare = $derived(ready && !cells.length);
	const reach = $derived(w.from + 2 * HOUR);
</script>

<a
	class={['ch', { focused, 'has-logo': !!channel.logo }]}
	{href}
	role="rowheader"
	aria-label={channel.name}
>
	{#if channel.logo}<ChannelLogo name={channel.name} logo={channel.logo} size={36} />{/if}
	<span class="ch-text">
		{#if channel.number != null}<span class="num">{channel.number}</span>{/if}
		<span class="ch-name">{channelMark(channel.name).text}</span>
	</span>
</a>
{#each cells as p (p.id)}
	{const air = $derived(airState(p, now))}
	<button
		class={['prog', air, { sel: selectedId === p.id }]}
		style:left="{offset + ((p.start - origin) / HOUR) * pxPerHour}px"
		style:width="{((p.end - p.start) / HOUR) * pxPerHour - 2}px"
		role="gridcell"
		aria-label="{p.title}, {clock(p.start)} to {clock(p.end)} on {channel.name}{p.recording
			? ', set to record'
			: ''}"
		onclick={() => onselect(p)}
	>
		<span class={['label', { follows: p.start < reach }]}>
			<span class="t">
				{#if p.recording}<span class="rec"></span>{/if}{p.title}
			</span>
			<span class="m">{clock(p.start)}{p.subtitle ? ` · ${p.subtitle}` : ''}</span>
		</span>
	</button>
{/each}
{#if bare}<span class="bare">No guide for this time</span>{/if}

<style>
	.ch {
		position: sticky;
		left: 0;
		z-index: 2;
		flex: none;
		display: flex;
		align-items: center;
		gap: 12px;
		width: var(--ch-w);
		height: 100%;
		padding: 0 10px 0 16px;
		background: var(--bg);
		border-bottom: 1px solid var(--line-soft);
		border-right: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.ch.focused {
		background: var(--elev2);
	}
	.ch:hover .ch-name {
		color: var(--action);
	}
	.ch-text {
		min-width: 0;
		line-height: 1.2;
	}
	.num {
		display: block;
		font-size: var(--fs-xs);
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.ch-name {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-weight: 600;
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.ch:not(.has-logo) .ch-name {
		font-size: var(--fs-md);
	}
	.prog {
		position: absolute;
		top: 2px;
		bottom: 2px;
		display: flex;
		align-items: center;
		border-radius: var(--r1);
		background: var(--elev1);
		text-align: left;
		/* clip, not hidden: hidden would make the cell the scroller its sticky title sticks to. */
		overflow: clip;
	}
	.prog:hover {
		background: var(--elev2);
	}
	.prog.live {
		background: color-mix(in srgb, var(--acc-live) 20%, var(--elev1));
	}
	.prog.past {
		color: var(--text-lo);
	}
	.prog.sel {
		outline: 2px solid var(--action);
		outline-offset: -2px;
	}
	.bare {
		position: sticky;
		left: calc(var(--ch-w) + 16px);
		align-self: center;
		margin-left: 16px;
		font-size: var(--fs-sm);
		color: var(--text-xlo);
	}
	.label {
		display: flex;
		flex-direction: column;
		gap: 2px;
		max-width: 100%;
		padding: 0 10px;
	}
	.follows {
		position: sticky;
		left: var(--ch-w);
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
	}
	.m {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.rec {
		display: inline-block;
		width: 8px;
		height: 8px;
		margin-right: 6px;
		border-radius: 50%;
		background: var(--err);
	}
	@media (max-width: 699px) {
		.ch {
			padding: 0 6px 0 12px;
		}
		.has-logo .ch-text {
			display: none;
		}
		.ch:not(.has-logo) .ch-name {
			font-size: var(--fs-sm);
		}
	}
</style>
