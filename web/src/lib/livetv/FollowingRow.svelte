<script lang="ts">
	import type { IptvEvent } from '#lib/api/iptv.js';
	import type { LivetvFollowAiring } from '#lib/api/types.js';
	import EventCard from './EventCard.svelte';
	import { airingEvent, iptvAirings } from './events.js';
	import { follows } from './follows.svelte.js';
	import { clock, dayLabel } from './guide.js';
	import { watchChannelHref } from './links.js';
	import { shownName } from './mark.js';
	import ShowCard from './ShowCard.svelte';

	/** What the followed teams and shows are doing on IPTV: events, guide channels, always on. */
	let {
		now,
		onstreams,
		onairing,
		onmanage
	}: {
		now: number;
		onstreams: (e: IptvEvent) => void;
		onairing: (a: LivetvFollowAiring) => void;
		onmanage: () => void;
	} = $props();

	const airings = $derived(iptvAirings(follows.airings));

	function note(a: LivetvFollowAiring): string {
		if (a.source === 'always_on') return 'always on';
		const channel = shownName({ source: 'iptv', name: a.channel.name });
		if (a.live) return `on now, ${channel}`;
		const day = dayLabel(a.start_time!, now);
		return `${day === 'Today' ? '' : `${day} `}${clock(a.start_time!)}, ${channel}`;
	}
</script>

{#if follows.failed && !follows.loaded}
	<p class="failed" role="status">
		Could not load what you follow.
		<button class="btn btn-quiet btn-sm" onclick={() => follows.load()}>Try again</button>
	</p>
{:else if follows.loaded}
	<section>
		<div class="head">
			<h2>Following</h2>
			<button class="btn btn-quiet btn-sm" onclick={onmanage}>Manage</button>
		</div>
		<p class="sub">
			{airings.length
				? 'Your teams and shows, wherever they turn up.'
				: follows.items.length
					? 'Nothing you follow is on in the next two days.'
					: 'Star a team or a show and it turns up here.'}
		</p>
		{#if airings.length}
			<div class="row">
				{#each airings as a (a.follow_id + a.source)}
					{#if a.source === 'event'}
						{const event = $derived(airingEvent(a))}
						<EventCard {event} {now} onstreams={() => onstreams(event)} />
					{:else if a.source === 'always_on'}
						<ShowCard
							title={a.title}
							image={a.image_url}
							tint={a.tint}
							note={note(a)}
							href={watchChannelHref('iptv', a.channel.id)}
						/>
					{:else}
						<ShowCard
							title={a.title}
							image={a.image_url}
							tint={a.tint}
							note={note(a)}
							onclick={() => onairing(a)}
						/>
					{/if}
				{/each}
			</div>
		{/if}
	</section>
{/if}

<style>
	.failed {
		margin-top: 20px;
		color: var(--text-lo);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.row {
		display: flex;
		gap: 10px;
		margin-inline: calc(-1 * var(--gutter));
		padding-inline: var(--gutter);
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
</style>
