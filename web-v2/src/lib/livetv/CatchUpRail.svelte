<script lang="ts">
	import { getIptvEpgFavourites } from '#lib/api/iptv.js';
	import Rail from '#lib/ui/Rail.svelte';
	import { clock, dayLabel, fromIptv } from './guide.js';
	import { watchChannelHref } from './links.js';
	import { shownName } from './mark.js';
	import { catchUpItems } from './schedule.js';
	import ShowCard from './ShowCard.svelte';

	/** What aired on favourite channels in the last day and is still in their archive. */
	let { now }: { now: number } = $props();

	const DAY = 86_400_000;
	async function load() {
		const t = Date.now();
		const { grid } = await getIptvEpgFavourites({
			from: new Date(t - DAY).toISOString(),
			to: new Date(t).toISOString()
		});
		return catchUpItems(fromIptv(grid), t);
	}
</script>

{#await load() then items}
	{#if items.length}
		<div class="bleed">
			<Rail title="Catch up">
				{#each items as c (c.channel.id + c.programme.id)}
					<ShowCard
						title={c.programme.title}
						image={c.programme.image}
						tint={c.programme.tint}
						note="{dayLabel(c.programme.start, now)} {clock(c.programme.start)}, {shownName(
							c.channel
						)}"
						href={watchChannelHref('iptv', c.channel.id, { catchup: c.programme.id })}
					/>
				{/each}
			</Rail>
		</div>
	{/if}
{:catch}
	<p class="muted">Could not load what you can catch up on.</p>
{/await}

<style>
	.bleed {
		margin-inline: calc(-1 * var(--gutter));
	}
</style>
