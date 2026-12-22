<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import * as api from '#lib/api/index.js';
	import type { LivetvSeriesRule, LivetvSeriesRuleInput } from '#lib/api/types.js';
	import type { IptvSeriesRuleInfo } from '#lib/api/iptv.js';
	import { Confirm, toasts } from '@koblibs/ui';
	import RecordingsHeader from '#lib/livetv/RecordingsHeader.svelte';
	import TunerRuleDialog from '#lib/livetv/TunerRuleDialog.svelte';
	import IptvRuleDialog from '#lib/livetv/IptvRuleDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { BLANK_RULE, ruleSummary, toInput } from '#lib/livetv/seriesRule.js';

	let { data } = $props();

	let tunerEdit = $state<{ id: string | null; initial: LivetvSeriesRuleInput } | null>(null);
	let iptvEdit = $state<{ rule: IptvSeriesRuleInfo | null } | null>(null);
	let deleting = $state<
		{ kind: 'tuner'; rule: LivetvSeriesRule } | { kind: 'iptv'; rule: IptvSeriesRuleInfo } | null
	>(null);

	// The guide's "Record the series" lands here with the programme to prefill.
	untrack(() => {
		const q = page.url.searchParams;
		const series = q.get('series');
		if (series && data.tunerRules) {
			const existing = data.tunerRules.find((r) => r.series_id === series);
			tunerEdit = existing
				? { id: existing.id, initial: toInput(existing) }
				: {
						id: null,
						initial: {
							...BLANK_RULE,
							series_id: series,
							title: q.get('title') ?? '',
							channel_ids: q.get('channel') ? [q.get('channel')!] : []
						}
					};
			void goto(link('/livetv/recordings/rules'), { replace: true, reset: false });
		}
	});

	const channelName = (id: string) => data.channels.find((c) => c.id === id)?.name;
	const refresh = () => void invalidateAll();

	async function setTunerEnabled(r: LivetvSeriesRule) {
		try {
			await api.updateLivetvSeriesRule(r.id, { enabled: !r.enabled });
			toasts.show(r.enabled ? `Paused the rule for ${r.title}` : `Resumed the rule for ${r.title}`);
			refresh();
		} catch (e) {
			toasts.error('Could not update the rule', e);
		}
	}

	async function setIptvEnabled(r: IptvSeriesRuleInfo) {
		try {
			await api.updateIptvSeriesRule(r.id, { enabled: !r.enabled });
			toasts.show(r.enabled ? 'Rule paused' : 'Rule resumed');
			refresh();
		} catch (e) {
			toasts.error('Could not update the rule', e);
		}
	}
</script>

<svelte:head><title>Series rules · kobbler</title></svelte:head>

<RecordingsHeader current="rules" />
<div class="page body">
	{#if !auth.canManage}
		<p class="empty">Series rules are managed by an admin.</p>
	{:else}
		{#if data.tunerRules}
			<section>
				<div class="sec-head">
					<h2>Antenna</h2>
					<button
						class="btn btn-quiet btn-sm"
						onclick={() => (tunerEdit = { id: null, initial: { ...BLANK_RULE } })}
					>
						<Plus size={16} /> New rule
					</button>
				</div>
				{#if data.tunerRules.length === 0}
					<p class="muted">
						No antenna rules. Open a programme in the guide and choose Record the series.
					</p>
				{:else}
					<ul>
						{#each data.tunerRules as r (r.id)}
							<li class={{ paused: !r.enabled }}>
								<button
									class="main"
									onclick={() => (tunerEdit = { id: r.id, initial: toInput(r) })}
								>
									<strong>{r.title}</strong>
									<span class="muted">{ruleSummary(toInput(r), channelName)}</span>
									<span class="muted">{r.enabled ? `${r.queued_count} queued` : 'Paused'}</span>
								</button>
								<div class="acts">
									<button class="btn btn-quiet btn-sm" onclick={() => setTunerEnabled(r)}>
										{r.enabled ? 'Pause' : 'Resume'}
									</button>
									<button
										class="btn btn-quiet btn-sm danger"
										onclick={() => (deleting = { kind: 'tuner', rule: r })}
									>
										Delete
									</button>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		<section>
			<div class="sec-head">
				<h2>IPTV</h2>
				<button class="btn btn-quiet btn-sm" onclick={() => (iptvEdit = { rule: null })}>
					<Plus size={16} /> New rule
				</button>
			</div>
			{#if data.iptvRules.length === 0}
				<p class="muted">No IPTV rules.</p>
			{:else}
				<ul>
					{#each data.iptvRules as r (r.id)}
						<li class={{ paused: !r.enabled }}>
							<button class="main" onclick={() => (iptvEdit = { rule: r })}>
								<strong>{r.title_pattern}</strong>
								<span class="muted">
									{[
										r.channel_id ? (data.iptvNames[r.channel_id] ?? 'One channel') : 'Any channel',
										r.record_new_only ? 'New episodes' : 'Every episode',
										r.keep_count ? `Keep ${r.keep_count}` : null,
										r.enabled ? null : 'Paused'
									]
										.filter(Boolean)
										.join(' · ')}
								</span>
							</button>
							<div class="acts">
								<button class="btn btn-quiet btn-sm" onclick={() => setIptvEnabled(r)}>
									{r.enabled ? 'Pause' : 'Resume'}
								</button>
								<button
									class="btn btn-quiet btn-sm danger"
									onclick={() => (deleting = { kind: 'iptv', rule: r })}
								>
									Delete
								</button>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

{#if tunerEdit}
	<TunerRuleDialog
		ruleId={tunerEdit.id}
		initial={tunerEdit.initial}
		channels={data.channels}
		onClose={() => (tunerEdit = null)}
		onsaved={refresh}
	/>
{/if}
{#if iptvEdit}
	<IptvRuleDialog
		rule={iptvEdit.rule}
		channelName={iptvEdit.rule?.channel_id ? (data.iptvNames[iptvEdit.rule.channel_id] ?? '') : ''}
		onClose={() => (iptvEdit = null)}
		onsaved={refresh}
	/>
{/if}
{#if deleting}
	{const d = $derived(deleting)}
	<Confirm
		title="Delete this series rule?"
		message={d.kind === 'tuner'
			? `Recordings it already queued for ${d.rule.title} are cancelled. Finished recordings stay.`
			: `New airings of ${d.rule.title_pattern} won't be recorded. Finished recordings stay.`}
		confirmLabel="Delete rule"
		onCancel={() => (deleting = null)}
		onConfirm={async () => {
			if (d.kind === 'tuner') await api.deleteLivetvSeriesRule(d.rule.id);
			else await api.deleteIptvSeriesRule(d.rule.id);
			deleting = null;
			toasts.show('Series rule deleted');
			refresh();
		}}
	/>
{/if}

<style>
	.body {
		padding-top: 8px;
	}
	section {
		margin-bottom: 28px;
	}
	.sec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 10px;
	}
	h2 {
		font-size: var(--fs-lg);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 520px), 1fr));
		gap: 8px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 10px 6px 6px;
		border-radius: var(--r3);
		background: var(--elev1);
		flex-wrap: wrap;
	}
	li.paused .main strong {
		color: var(--text-lo);
	}
	.main {
		flex: 1;
		min-width: min(100%, 200px);
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px 10px;
		text-align: left;
		border-radius: var(--r2);
	}
	.main:hover {
		background: var(--elev2);
	}
	.main span {
		font-size: var(--fs-sm);
	}
	.acts {
		display: flex;
		gap: 6px;
	}
	.danger {
		color: var(--err);
	}
</style>
