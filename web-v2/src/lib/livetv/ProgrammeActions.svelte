<script lang="ts">
	import History from '@lucide/svelte/icons/history';
	import Play from '@lucide/svelte/icons/play';
	import Repeat from '@lucide/svelte/icons/repeat';
	import Star from '@lucide/svelte/icons/star';
	import { link } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { follows } from './follows.svelte.js';
	import {
		airState,
		canCatchUp,
		UNTITLED,
		type GuideChannel,
		type GuideProgramme
	} from './guide.js';
	import { watchChannelHref } from './links.js';
	import { toggleRecording } from './record.js';
	import RecordButton from './RecordButton.svelte';

	/** Everything that can be done with one programme. */
	let {
		programme: p,
		channel,
		now,
		onchanged
	}: {
		programme: GuideProgramme;
		channel: GuideChannel;
		now: number;
		onchanged: () => void;
	} = $props();

	const air = $derived(airState(p, now));
	const following = $derived(follows.has(p.title));
	let busy = $state(false);

	async function record() {
		busy = true;
		if (await toggleRecording(p, channel)) onchanged();
		busy = false;
	}
</script>

{#if air === 'live'}
	<a class="btn btn-primary" href={watchChannelHref(channel.source, channel.id)}>
		<Play size={18} fill="currentColor" /> Watch
	</a>
{:else if auth.canManage && canCatchUp(p, channel, now)}
	<a class="btn btn-primary" href={watchChannelHref('iptv', channel.id, { catchup: p.id })}>
		<History size={18} /> Watch from the archive
	</a>
{/if}
{#if auth.canManage && air !== 'past'}
	<RecordButton recording={!!p.recording} {busy} onclick={record} />
{/if}
{#if p.title !== UNTITLED}
	<button
		class={['btn btn-quiet follow', { on: following }]}
		aria-pressed={following}
		onclick={() => follows.toggle(p.title, 'title')}
	>
		<Star size={17} fill={following ? 'currentColor' : 'none'} />
		{following ? 'Following' : 'Follow'}
	</button>
{/if}
{#if auth.canManage && p.seriesId && air !== 'past'}
	<a
		class="btn btn-quiet"
		href={link('/livetv/recordings/rules', {
			series: p.seriesId,
			title: p.title,
			channel: channel.id
		})}
	>
		<Repeat size={17} /> Record the series
	</a>
{/if}

<style>
	.follow.on :global(svg) {
		color: var(--acc-home);
	}
</style>
