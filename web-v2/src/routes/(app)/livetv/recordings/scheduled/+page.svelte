<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import RecordingsPage from '#lib/livetv/RecordingsPage.svelte';
	import RecordingRow from '#lib/livetv/RecordingRow.svelte';
	import SlotRecordingDialog from '#lib/livetv/SlotRecordingDialog.svelte';
	import { invalidateAll } from '$app/navigation';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { splitRecordings } from '#lib/livetv/recordings.js';
	import { byDay } from '#lib/livetv/schedule.js';

	let { data } = $props();
	let slot = $state(false);
	const queued = $derived(splitRecordings(data.rows).scheduled);
	const ruleName = (id: string | null) => data.rules.find((r) => r.id === id)?.title;
</script>

<svelte:head><title>Scheduled recordings · kobbler</title></svelte:head>

<RecordingsPage current="scheduled">
	{#snippet tools()}
		{#if auth.canManage}
			<button
				class="btn btn-quiet btn-sm slot"
				aria-label="Record an IPTV time slot"
				onclick={() => (slot = true)}
			>
				<Plus size={16} /> <span>Record an IPTV time slot</span>
			</button>
		{/if}
	{/snippet}
	{#snippet children({ now, remove })}
		{#if queued.length === 0}
			<div class="empty">
				<h2>Nothing queued</h2>
				<p>
					Series rules re-run whenever the guide refreshes, so their recordings appear here a day or
					two ahead. {#if auth.canManage}<a href={link('/livetv/recordings/rules')}>
							Series rules
						</a>{/if}
				</p>
			</div>
		{/if}
		{#each byDay(queued, (r) => r.start, now) as day (day.label)}
			<section>
				<h2>{day.label}</h2>
				<div class="list">
					{#each day.items as rec (rec.key)}
						<div>
							<RecordingRow {rec} {now} onremove={remove} />
							{#if ruleName(rec.ruleId)}<p class="rule muted">
									From the series rule for {ruleName(rec.ruleId)}
								</p>{/if}
						</div>
					{/each}
				</div>
			</section>
		{/each}
	{/snippet}
</RecordingsPage>

{#if slot}
	<SlotRecordingDialog onClose={() => (slot = false)} onsaved={() => void invalidateAll()} />
{/if}

<style>
	section {
		margin-bottom: 24px;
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
	.rule {
		font-size: var(--fs-xs);
		padding: 4px 12px 0;
	}
	.empty h2 {
		color: var(--text-hi);
	}
	.empty a {
		color: var(--action);
	}
	@media (max-width: 699px) {
		.slot {
			padding: 0 12px;
		}
		.slot span {
			display: none;
		}
	}
</style>
