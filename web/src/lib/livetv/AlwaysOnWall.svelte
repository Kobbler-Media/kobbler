<script lang="ts">
	import { onMount } from 'svelte';
	import { getIptvAlwaysOn, type IptvAlwaysOn } from '#lib/api/iptv.js';
	import { addPage } from '#lib/state/addPage.js';
	import { watchChannelHref } from './links.js';
	import ShowCard from './ShowCard.svelte';

	/** Channels that play one show around the clock, as a wall that loads on as it is scrolled. */
	let { q = '', onfound }: { q?: string; onfound?: (total: number) => void } = $props();

	const PAGE = 60;
	let items = $state.raw<IptvAlwaysOn[]>([]);
	let total = $state<number | null>(null);
	let failed = $state(false);
	let busy = false;

	const keyOf = (s: IptvAlwaysOn) => s.channels[0]?.id ?? s.title;

	async function more() {
		if (busy || (total !== null && items.length >= total)) return;
		busy = true;
		try {
			const r = await getIptvAlwaysOn({
				search: q || undefined,
				limit: PAGE,
				offset: items.length
			});
			items = addPage(items, r.items, keyOf);
			// A short page ends the list even if the count has moved on.
			total = r.items.length ? r.total : items.length;
			failed = false;
			onfound?.(total);
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
	onMount(() => void more());

	function onscroll(e: Event) {
		const el = e.currentTarget as HTMLElement;
		if (el.scrollLeft + el.clientWidth * 2 > el.scrollWidth) void more();
	}
</script>

{#if items.length || failed}
	<section>
		<h2>Always on</h2>
		<p class="sub">Channels that play one show around the clock.</p>
		{#if failed}
			<p class="muted">
				Could not load {items.length ? 'more of these' : 'these'}.
				<button class="btn btn-quiet btn-sm" onclick={more}>Try again</button>
			</p>
		{/if}
		<div class={['wall', { short: (total ?? 0) < 12 }]} {onscroll}>
			{#each items as s (keyOf(s))}
				<ShowCard
					title={s.title}
					image={s.image_url ?? s.poster_url}
					tint={s.tint}
					named={false}
					href={watchChannelHref('iptv', s.channels[0].id)}
				/>
			{/each}
		</div>
	</section>
{/if}

<style>
	.wall {
		--show-w: 196px;
		--show-ratio: 16 / 9;
		--show-r: 10px;
		display: grid;
		grid-template-rows: repeat(3, auto);
		grid-auto-flow: column;
		grid-auto-columns: 196px;
		gap: 8px;
		margin-inline: calc(-1 * var(--gutter));
		padding-inline: var(--gutter);
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
	.short {
		grid-template-rows: auto;
	}
	.wall > :global(*) {
		content-visibility: auto;
	}
</style>
