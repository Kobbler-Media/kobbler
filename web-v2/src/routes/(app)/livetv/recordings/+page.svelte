<script lang="ts">
	import RecordingsPage from '#lib/livetv/RecordingsPage.svelte';
	import RecordingRow from '#lib/livetv/RecordingRow.svelte';
	import { splitRecordings } from '#lib/livetv/recordings.js';
	import { byDay } from '#lib/livetv/schedule.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';

	let { data } = $props();
	const split = $derived(splitRecordings(data.rows));
	const used = $derived(split.done.reduce((n, r) => n + (r.sizeBytes ?? 0), 0));
	const tunersBusy = $derived(
		data.leases ? `${data.leases.in_use} of ${data.leases.total} tuners in use` : null
	);
</script>

<svelte:head><title>Recordings · Live TV · kobbler</title></svelte:head>

<RecordingsPage current="recorded">
	{#snippet children({ now, remove, adbreaks })}
		{#if split.live.length}
			<section>
				<h2>Recording now</h2>
				<div class="list">
					{#each split.live as rec (rec.key)}<RecordingRow {rec} {now} onremove={remove} />{/each}
				</div>
			</section>
		{/if}
		{#if split.done.length === 0 && split.live.length === 0}
			<div class="empty">
				<h2>Nothing recorded yet</h2>
				<p>Pick a programme in the guide and choose Record, or set up a series rule.</p>
			</div>
		{/if}
		{#if used}
			<p class="muted used">
				{joinMeta(`${split.done.length} recorded`, formatBytes(used), tunersBusy)}
			</p>
		{/if}
		{#each byDay(split.done, (r) => r.start, now) as day (day.label)}
			<section>
				<h2>{day.label}</h2>
				<div class="list">
					{#each day.items as rec (rec.key)}<RecordingRow
							{rec}
							{now}
							onremove={remove}
							onadbreaks={adbreaks}
						/>{/each}
				</div>
			</section>
		{/each}
	{/snippet}
</RecordingsPage>

<style>
	section {
		margin-bottom: 24px;
	}
	.used {
		margin-bottom: 12px;
		font-size: var(--fs-sm);
	}
	h2 {
		font-size: var(--fs-lg);
		margin-bottom: 10px;
	}
	.list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 520px), 1fr));
		gap: 8px;
	}
	.empty h2 {
		color: var(--text-hi);
	}
</style>
