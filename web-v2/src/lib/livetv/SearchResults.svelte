<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { GuideItem } from './bundle.js';
	import type { GuideChannel, Hit } from './guide.js';
	import type { GuideStore } from './guideStore.svelte.js';
	import HitList from './HitList.svelte';
	import Lanes from './Lanes.svelte';

	let {
		q,
		store,
		hits,
		now,
		others = false,
		menu,
		onopen
	}: {
		q: string;
		store: GuideStore;
		hits: Promise<Hit[]>;
		now: number;
		/** Something else on the page matched, so an empty guide is not "nothing". */
		others?: boolean;
		menu: Snippet<[GuideChannel, () => void]>;
		onopen: (item: GuideItem, c: GuideChannel) => void;
	} = $props();

	// Programmes come after a short run of channels, so a broad word never buries them.
	const FEW = 6;
	let all = $state(false);
	const short = $derived(!all && store.total > FEW);
</script>

{#if store.total}
	<section>
		<h2>Channels</h2>
		<Lanes {store} at={null} {now} limit={short ? FEW : undefined} {menu} {onopen} />
		{#if short}
			<button class="btn btn-quiet btn-sm" onclick={() => (all = true)}>
				Show all {store.total.toLocaleString('en-GB')} channels
			</button>
		{/if}
	</section>
{/if}
{#await hits}
	<p class="muted">Searching the guide…</p>
{:then found}
	{#if found.length}
		<section>
			<h2>In the guide</h2>
			<HitList hits={found} {now} {onopen} />
		</section>
	{:else if !store.total && !others}
		<div class="empty">
			<h2>Nothing matches "{q}"</h2>
			<p>Try a channel name or a programme.</p>
		</div>
	{/if}
{:catch}
	<p class="muted">The guide could not be searched. Try again in a moment.</p>
{/await}

<style>
	section {
		margin-top: 24px;
	}
	section h2 {
		margin-bottom: 12px;
	}
	.muted {
		margin-top: 20px;
	}
	.btn {
		margin-top: 4px;
	}
</style>
