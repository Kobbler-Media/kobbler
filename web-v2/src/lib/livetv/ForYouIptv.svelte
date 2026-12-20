<script lang="ts">
	import * as api from '#lib/api/index.js';
	import Rail from '#lib/ui/Rail.svelte';
	import { route } from '#lib/shell/link.js';
	import ChannelCard from './ChannelCard.svelte';
	import { clock, dayLabel, fromIptv, minutesLabel, progress } from './guide.js';
	import { watchChannelHref } from './links.js';
	import { catchUpItems } from './schedule.js';

	let { now, onalerts }: { now: number; onalerts: () => void } = $props();

	const DAY = 86_400_000;

	async function load() {
		const t = Date.now();
		const [matches, grid] = await Promise.all([
			api.getIptvWatchMatches(),
			api.getIptvEpgFavourites({
				from: new Date(t - DAY).toISOString(),
				to: new Date(t).toISOString()
			})
		]);
		return {
			live: matches.filter((m) => m.is_live),
			upcoming: matches.filter((m) => !m.is_live),
			catchup: catchUpItems(fromIptv(grid.grid), t)
		};
	}
	let picks = $state(load());
	/** The alerts dialog changed what counts as a match. */
	export function reload() {
		picks = load();
	}
</script>

{#await picks then { live, upcoming, catchup }}
	{#if live.length}
		<Rail title="Your alerts, on now">
			{#each live as m (m.watch_id + m.channel_id + m.start_time)}
				<ChannelCard
					href={watchChannelHref('iptv', m.channel_id)}
					name={m.channel_name}
					logo={m.channel_icon_url}
					title={m.epg_title}
					meta="{m.channel_name} · {minutesLabel((Date.parse(m.stop_time) - now) / 60_000)} left"
					progress={progress(
						{ start: Date.parse(m.start_time), end: Date.parse(m.stop_time) },
						now
					)}
				/>
			{/each}
		</Rail>
	{/if}
	{#if upcoming.length}
		<Rail title="Coming up">
			{#each upcoming as m (m.watch_id + m.channel_id + m.start_time)}
				<ChannelCard
					href={route('/livetv/iptv/[id]', { id: m.channel_id })}
					name={m.channel_name}
					logo={m.channel_icon_url}
					title={m.epg_title}
					meta="{dayLabel(m.start_time, now)} {clock(m.start_time)} · {m.channel_name}"
				/>
			{/each}
		</Rail>
	{/if}
	{#if catchup.length}
		<Rail title="Catch up">
			{#each catchup as c (c.channel.id + c.programme.id)}
				<ChannelCard
					href={watchChannelHref('iptv', c.channel.id, { catchup: c.programme.id })}
					name={c.channel.name}
					logo={c.channel.logo}
					title={c.programme.title}
					meta="{dayLabel(c.programme.start, now)} {clock(c.programme.start)} · {c.channel.name}"
				/>
			{/each}
		</Rail>
	{/if}
	{#if !live.length && !upcoming.length && !catchup.length}
		<div class="empty">
			<h2>Nothing for you yet</h2>
			<p>Set an alert and programmes that match it show up here when they air.</p>
			<button class="btn btn-ghost" onclick={onalerts}>Programme alerts</button>
		</div>
	{/if}
{:catch}
	<p class="empty">Could not load this. Try again in a moment.</p>
{/await}

<style>
	.empty h2 {
		color: var(--text-hi);
		margin-bottom: 8px;
	}
	.empty .btn {
		margin-top: 16px;
	}
</style>
