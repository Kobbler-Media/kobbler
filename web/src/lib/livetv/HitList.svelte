<script lang="ts">
	import Art from '#lib/ui/Art.svelte';
	import type { GuideItem } from './bundle.js';
	import ChannelMark from './ChannelMark.svelte';
	import { airState, dayLabel, timeRange, type GuideChannel, type Hit } from './guide.js';
	import { shownName } from './mark.js';
	import StarButton from './StarButton.svelte';

	let {
		hits,
		now,
		onopen
	}: { hits: Hit[]; now: number; onopen: (item: GuideItem, c: GuideChannel) => void } = $props();

	const itemOf = ({ programme: p }: Hit): GuideItem => ({ start: p.start, end: p.end, shows: [p] });
</script>

<ul class="hits">
	{#each hits as h (h.channel.id + h.programme.id)}
		<li>
			<button class="hit" onclick={() => onopen(itemOf(h), h.channel)}>
				<span class="pic">
					{#if h.programme.image}<Art src={h.programme.image} seed={h.programme.title} />
					{:else}<ChannelMark channel={h.channel} />{/if}
				</span>
				<span class="txt">
					<span class="t">{h.programme.title}</span>
					<span class="m">
						{dayLabel(h.programme.start, now)} · {timeRange(h.programme.start, h.programme.end)}{h
							.channel.name
							? ` · ${shownName(h.channel)}`
							: ''}
					</span>
				</span>
				{#if airState(h.programme, now) === 'live'}<span class="live">Live</span>{/if}
			</button>
			<StarButton title={h.programme.title} match="title" />
		</li>
	{/each}
</ul>

<style>
	.hits {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr));
		gap: 4px 16px;
	}
	li {
		display: flex;
		align-items: center;
	}
	.hit {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 64px;
		padding: 8px 12px;
		border-radius: var(--r2);
		text-align: left;
	}
	.hit:hover {
		background: var(--elev1);
	}
	.pic {
		--mark-h: 34px;
		flex: none;
		display: grid;
		place-items: center;
		width: 85px;
		height: 48px;
		border-radius: 8px;
		overflow: hidden;
		text-align: center;
	}
	.txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	.t {
		font-weight: 600;
	}
	.m {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.live {
		padding: 2px 10px;
		border-radius: var(--pill);
		background: var(--acc-live);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
</style>
