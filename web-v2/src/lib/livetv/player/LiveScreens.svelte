<script lang="ts">
	import Screen, { type ScreenAction } from '#lib/player/status/Screen.svelte';
	import Details from '#lib/player/status/Details.svelte';
	import ChannelMark from '../ChannelMark.svelte';
	import { shownName } from '../mark.js';
	import BusyList from './BusyList.svelte';
	import type { IptvFeed } from './iptvFeed.svelte.js';
	import type { LiveGuide } from './liveGuide.svelte.js';
	import { nextLine, type LiveRow } from './liveRows.js';
	import type { TunerFeed } from './tunerFeed.svelte.js';

	/** Everything said while there is no picture: tuning, changing, busy and failed. */
	let {
		feed,
		guide,
		row,
		last,
		now,
		first,
		onpick,
		onlast,
		onchannels
	}: {
		feed: TunerFeed | IptvFeed;
		guide: LiveGuide;
		row: LiveRow;
		last: LiveRow | null;
		now: number;
		/** Nothing has been on screen yet. */
		first: boolean;
		onpick: (r: LiveRow) => void;
		onlast: () => void;
		onchannels: () => void;
	} = $props();

	let details = $state(false);
	const name = $derived(shownName(row.channel));
	const iptv = $derived(feed.source === 'iptv' ? (feed as IptvFeed) : null);
	const joinable = $derived(feed.busy ? guide.joinable(now) : []);

	$effect(() => {
		if (!feed.error) return;
		if (feed.busy) void guide.loadTuners();
		void iptv?.loadStreams().catch(() => {});
	});

	const others = $derived((iptv?.streams.length ?? 1) - 1);
	const failure = $derived(
		iptv
			? {
					title: `${name} stopped`,
					more:
						others > 0
							? `${others === 1 ? 'One more stream carries' : `${others} more streams carry`} this channel.`
							: ''
				}
			: { title: `${name} isn't coming through`, more: '' }
	);
	const actions = $derived<ScreenAction[]>([
		iptv?.nextStream
			? {
					label: `Try stream ${iptv.nextStream.number}`,
					onclick: () => iptv.nextStream && void iptv.pick(iptv.nextStream.stream.id)
				}
			: { label: 'Try again', onclick: () => void feed.retry() },
		...(last ? [{ label: `Back to ${shownName(last.channel)}`, onclick: onlast }] : []),
		{ label: 'Channels', onclick: onchannels },
		{ label: details ? 'Hide details' : 'Details', onclick: () => (details = !details) }
	]);
</script>

{#snippet mark()}<ChannelMark channel={row.channel} />{/snippet}
{#snippet changing()}<span>Changing to</span><ChannelMark channel={row.channel} />{/snippet}

{#if feed.error && feed.busy}
	<Screen
		alert
		title={guide.tuners ? `All ${guide.tuners.total} tuners are busy` : 'Every tuner is busy'}
		lines={[
			joinable.length
				? 'These are already on, so you can join any of them.'
				: 'Try again when a recording or another screen has finished.'
		]}
		actions={[
			...(joinable.length ? [] : [{ label: 'Try again', onclick: () => void feed.retry() }]),
			...(last ? [{ label: `Back to ${shownName(last.channel)}`, onclick: onlast }] : [])
		]}
	>
		<BusyList rows={joinable} current={null} {now} {onpick} />
	</Screen>
{:else if feed.error}
	<Screen alert title={failure.title} lines={[feed.error, failure.more]} {actions}>
		{#if details}<Details facts={[['channel', row.channel.name], ...feed.facts]} />{/if}
	</Screen>
{:else}
	<Screen
		title={row.show?.title ?? name}
		who={first ? mark : changing}
		lines={first ? [nextLine(row.next)] : []}
		progress="some"
	/>
{/if}
