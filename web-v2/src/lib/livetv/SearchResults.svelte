<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChannelList from './ChannelList.svelte';
	import HitList from './HitList.svelte';
	import type { GuideChannel, GuideProgramme, Hit } from './guide.js';
	import type { GuideStore } from './guideStore.svelte.js';

	let {
		q,
		store,
		hits,
		now,
		menu,
		onselect
	}: {
		q: string;
		store: GuideStore;
		hits: Promise<Hit[]>;
		now: number;
		menu: Snippet<[GuideChannel, () => void]>;
		onselect: (p: GuideProgramme, c: GuideChannel) => void;
	} = $props();

	// Programmes come after a short run of channels, so a broad word never buries them.
	const FEW = 6;
	let all = $state(false);
	const short = $derived(!all && store.total > FEW);
</script>

{#if store.total}
	<ChannelList {store} lead={[]} label="Channels" limit={short ? FEW : undefined} {now} {menu} />
	{#if short}
		<button class="btn btn-quiet btn-sm more" onclick={() => (all = true)}>
			Show all {store.total.toLocaleString('en-GB')} channels
		</button>
	{/if}
{/if}
{#await hits}
	<p class="muted">Searching the guide…</p>
{:then found}
	{#if found.length}
		<h2>In the guide</h2>
		<HitList hits={found} {now} {onselect} />
	{:else if !store.total}
		<div class="empty">
			<h2>Nothing matches "{q}"</h2>
			<p>Try a channel name or a programme.</p>
		</div>
	{/if}
{:catch}
	<p class="muted">The guide could not be searched. Try again in a moment.</p>
{/await}

<style>
	h2 {
		margin: 20px 0 8px;
		font-size: var(--fs-lg);
	}
	.more {
		margin: 8px 0 4px;
	}
</style>
