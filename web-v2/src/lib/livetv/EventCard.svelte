<script lang="ts">
	import type { IptvEvent } from '#lib/api/iptv.js';
	import { eventColour, eventNames } from './events.js';
	import { clock, dayLabel } from './guide.js';
	import { watchChannelHref } from './links.js';
	import StarButton from './StarButton.svelte';

	let {
		event: e,
		now,
		onstreams
	}: { event: IptvEvent; now: number; onstreams: () => void } = $props();

	const names = $derived(eventNames(e));
	const day = $derived(dayLabel(e.starts_at, now));
	const count = $derived(e.channels.length);
	const label = $derived(names.join(' against '));
</script>

<div class="event" style:background={eventColour(e.competition)}>
	{#if e.live && count}
		<a class="hit" href={watchChannelHref('iptv', e.channels[0].id)} aria-label="Watch {label}"></a>
	{:else}
		<button class="hit" onclick={onstreams} aria-label="Channels for {label}"></button>
	{/if}
	<span class="top">
		{#if e.live}<span class="live">Live</span>{:else}{day === 'Today' ? '' : `${day} `}{clock(
				e.starts_at
			)}{/if}
		<span class="comp">{e.competition ?? ''}</span>
	</span>
	<span class="names">
		{#each names as name, i (i)}
			<span class="name">
				<b class={{ long: names.length > 1 && name.length > 34 }}>{name}</b>
				<StarButton title={name} match="contains" />
			</span>
		{/each}
	</span>
	<button class="streams" onclick={onstreams}>
		{e.live ? `Started ${clock(e.starts_at)} · ` : ''}{count}
		{count === 1 ? 'stream' : 'streams'}
	</button>
</div>

<style>
	/* White on a dark sport colour in both themes, as text on art is. */
	.event {
		--star-off: #ffffffb0;
		--star-on: #f0be55;
		position: relative;
		flex: none;
		display: flex;
		flex-direction: column;
		width: 252px;
		height: 164px;
		padding: 14px 6px 8px 16px;
		border-radius: 14px;
		color: #fff;
	}
	.hit {
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.hit:focus-visible {
		border-radius: inherit;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 7px;
		padding-right: 10px;
		color: #ffffffd0;
		font-size: 13px;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.comp {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.live {
		padding: 0 8px;
		border-radius: var(--pill);
		background: #ee7d4f;
		color: #241d0a;
		font-weight: 600;
	}
	.names {
		margin-top: auto;
	}
	.name {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.name :global(.star) {
		position: relative;
		height: 30px;
	}
	b {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		min-width: 0;
		overflow-wrap: anywhere;
		font-family: var(--font-display);
		font-size: 20px;
		font-weight: 700;
		line-height: 1.12;
	}
	b.long {
		font-size: 17px;
	}
	.streams {
		position: relative;
		align-self: flex-start;
		min-height: 28px;
		color: #ffffffb8;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.streams:hover {
		color: #fff;
		text-decoration: underline;
	}
</style>
