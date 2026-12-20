<script lang="ts">
	import HiddenChannels from '#lib/livetv/review/HiddenChannels.svelte';
	import UnmatchedStreams from '#lib/livetv/review/UnmatchedStreams.svelte';
	import LiveHeader from '#lib/livetv/LiveHeader.svelte';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
</script>

<svelte:head><title>Review streams · IPTV · kobbler</title></svelte:head>

<LiveHeader
	title="Review streams"
	current={null}
	source="iptv"
	back={link('/livetv', { source: 'iptv' })}
>
	{#snippet section()}<p><strong>Review streams</strong></p>{/snippet}
</LiveHeader>
<div class="page narrow">
	<p class="muted">
		Sort out streams that did not match a channel, and bring back channels that were hidden.
	</p>
	<div class="stack">
		<UnmatchedStreams unmatched={data.unmatched} providers={data.providers} />
		<HiddenChannels channels={data.hidden.items} total={data.hidden.total} />
	</div>
</div>

<style>
	.narrow {
		max-width: 1000px;
		padding-top: 8px;
	}
	.narrow > .muted {
		margin-bottom: 16px;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
