<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import { untrack } from 'svelte';
	import type { IptvSource } from '#lib/api/types.js';
	import SidePanel from '#lib/player/ui/SidePanel.svelte';
	import StreamLine from '#lib/player/stream/StreamLine.svelte';
	import StreamsLoading from '#lib/player/stream/StreamsLoading.svelte';
	import type { IptvFeed } from './iptvFeed.svelte.js';
	import { streamQuality } from './streamQuality.js';

	/** The streams that carry this channel, best first as the server ranks them. */
	let { feed, onclose }: { feed: IptvFeed; onclose: () => void } = $props();
	const listed = untrack(() => feed.loadStreams());

	function choose(s: IptvSource) {
		onclose();
		if (s.id !== feed.streamId) void feed.pick(s.id);
	}
	const count = $derived(`${feed.streams.length} stream${feed.streams.length === 1 ? '' : 's'}`);
</script>

{#snippet foot()}<p>{count}</p>{/snippet}

<SidePanel label="Switch stream" size="wide" low short {foot} {onclose}>
	{#await listed}
		<StreamsLoading />
	{:then}
		{#each feed.streams as s (s.id)}
			<StreamLine
				quality={streamQuality(s.quality)}
				name={s.name ?? 'Unnamed stream'}
				facts="Health {s.health_score} of 100"
				source={s.provider_name ?? ''}
				state={s.id === feed.streamId ? 'playing' : 'ready'}
				label={s.id === feed.streamId ? 'Playing' : ''}
				onclick={() => choose(s)}
			/>
		{/each}
	{:catch e}
		<p role="alert">{errorText(e, 'Could not look for streams.')}</p>
	{/await}
</SidePanel>

<style>
	p {
		margin: 4px 12px 6px;
		color: var(--text-md);
		font-size: 13.5px;
	}
</style>
