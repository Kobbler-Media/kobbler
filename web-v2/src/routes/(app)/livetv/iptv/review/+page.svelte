<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import HiddenChannels from '#lib/livetv/review/HiddenChannels.svelte';
	import UnmatchedStreams from '#lib/livetv/review/UnmatchedStreams.svelte';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
</script>

<svelte:head><title>Review streams · IPTV · kobbler</title></svelte:head>

<div class="page narrow">
	<a class="back" href={link('/livetv/iptv')}><ChevronLeft size={18} /> IPTV channels</a>
	<div class="page-head">
		<div>
			<h1>Review streams</h1>
			<p class="muted">
				Sort out streams that did not match a channel, and bring back channels that were hidden.
			</p>
		</div>
	</div>
	<div class="stack">
		<UnmatchedStreams unmatched={data.unmatched} providers={data.providers} />
		<HiddenChannels channels={data.hidden.items} total={data.hidden.total} />
	</div>
</div>

<style>
	.narrow {
		max-width: 1000px;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		color: var(--text-lo);
		font-weight: 600;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
