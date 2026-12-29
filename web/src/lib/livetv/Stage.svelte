<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import { joinMeta } from '#lib/media/format.js';
	import { bundleTitle, faceOf, isBundle, type GuideItem } from './bundle.js';
	import ChannelMark from './ChannelMark.svelte';
	import { airState, clock, dayLabel, duration, timeRange, type GuideChannel } from './guide.js';
	import { watchChannelHref } from './links.js';
	import ProgrammeActions from './ProgrammeActions.svelte';
	import { tintVars } from './tint.js';

	/** The programme the guide points at, with its art behind the header. */
	let {
		item,
		channel,
		now,
		onopen,
		onchanged
	}: {
		item: GuideItem | undefined;
		channel: GuideChannel;
		now: number;
		onopen: (item: GuideItem) => void;
		onchanged: () => void;
	} = $props();

	const many = $derived(!!item && isBundle(item));
	const p = $derived(item?.shows[0]);
	const face = $derived(item && faceOf(item));
	const air = $derived(item && airState(item, now));
	const title = $derived(item ? bundleTitle(item.shows) : 'No listings');
	const day = $derived(p && dayLabel(p.start, now));
	const when = $derived(
		!item || !p
			? ''
			: air === 'live'
				? `On now, ${duration((many ? item.end : p.end) - now)} left`
				: air === 'past'
					? 'Finished'
					: p.start - now < 6 * 3_600_000
						? `Starts in ${duration(p.start - now)}`
						: `${day} at ${clock(p.start)}`
	);
	const facts = $derived(
		item && p
			? joinMeta(
					day === 'Today' ? null : day,
					timeRange(p.start, many ? item.end : p.end),
					many ? `${item.shows.length} short shows` : p.subtitle,
					many ? null : p.genres.join(', ')
				)
			: ''
	);
	const about = $derived(
		!item || !p
			? 'This channel has no guide for this time, but you can still watch it.'
			: many
				? item.shows.map((s) => `${clock(s.start)} ${s.title}`).join(', ')
				: p.synopsis
	);
	let failed = $state<string | null>(null);
	const art = $derived(face?.image && face.image !== failed ? face.image : null);
</script>

<section class="stage" style={tintVars(face?.tint ?? null, 34)} aria-label="Selected programme">
	{#key art}
		{#if art}<img class="pic" src={art} alt="" onerror={() => (failed = art)} />{/if}
	{/key}
	<div class="who">
		<ChannelMark {channel} />
		{#if channel.number != null}<span>{channel.number}</span>{/if}
		<span>{when}</span>
	</div>
	<h2 class={{ long: title.length > 26 }}>{title}</h2>
	<p class="facts">{facts}</p>
	<p class="about">{about}</p>
	<div class="acts">
		{#if item && p && !many}
			<ProgrammeActions programme={p} {channel} {now} {onchanged} />
		{:else}
			{#if !item || air === 'live'}
				<a class="btn btn-primary" href={watchChannelHref(channel.source, channel.id)}>
					<Play size={18} fill="currentColor" /> Watch
				</a>
			{/if}
			{#if item}
				<button class="btn btn-quiet" onclick={() => onopen(item)}>
					See the {item.shows.length} shows
				</button>
			{/if}
		{/if}
	</div>
</section>

<style>
	/* The art runs up behind the page's tabs and the top bar. */
	.stage {
		--above: calc(var(--topbar-h) + var(--head-h));
		position: relative;
		z-index: -1;
		flex: none;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 8px;
		height: calc(var(--above) + 254px);
		margin-top: calc(-1 * var(--above));
		padding: 0 var(--gutter) 14px;
		background: linear-gradient(hsl(var(--h) var(--s) var(--tint-stage)), var(--bg));
	}
	.pic {
		position: absolute;
		top: 0;
		right: 0;
		z-index: -1;
		height: calc(100% + 52px);
		max-width: 68%;
		aspect-ratio: 16 / 9;
		object-fit: cover;
		mask: linear-gradient(90deg, transparent, #000 42%), linear-gradient(#000 62%, transparent);
		mask-composite: intersect;
		animation: arrive 0.4s var(--ease);
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	.who {
		--mark-w: 84px;
		--mark-h: 28px;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 28px;
		color: var(--text-md);
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}
	h2 {
		max-width: min(15em, 60%);
		font-size: clamp(28px, 3.2vw, 44px);
		font-weight: 700;
		line-height: 1.05;
		text-wrap: balance;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		padding-bottom: 0.08em;
	}
	h2.long {
		font-size: clamp(22px, 2.2vw, 30px);
	}
	.facts {
		max-width: 60%;
		min-height: 1.45em;
		overflow: hidden;
		color: var(--text-md);
		font-weight: 500;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-variant-numeric: tabular-nums;
	}
	.about {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		max-width: 56ch;
		min-height: 2.9em;
		color: var(--text-md);
	}
	.acts {
		display: flex;
		gap: 10px;
		min-height: 44px;
		margin-top: 4px;
	}
	.acts :global(.btn-quiet) {
		background: color-mix(in srgb, var(--text-hi) 13%, transparent);
	}
	.acts :global(.btn-quiet:hover:not(:disabled)) {
		background: color-mix(in srgb, var(--text-hi) 20%, transparent);
	}
	@media (max-height: 780px) {
		.stage {
			height: calc(var(--above) + 206px);
		}
		.about {
			display: none;
		}
	}
	@media (max-width: 899px) {
		.pic {
			opacity: 0.5;
		}
		h2,
		.facts {
			max-width: 80%;
		}
	}
</style>
