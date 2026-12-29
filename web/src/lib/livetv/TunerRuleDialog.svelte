<script lang="ts">
	import { untrack } from 'svelte';
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type {
		LivetvChannel,
		LivetvSeriesRuleInput,
		LivetvSeriesRulePreview
	} from '#lib/api/types.js';
	import { clock, dayLabel } from './guide.js';
	import {
		CLASH,
		WEEKDAYS,
		episodeMode,
		ruleProblem,
		toggled,
		withEpisodeMode
	} from './seriesRule.js';

	let {
		ruleId = null,
		initial,
		channels,
		onClose,
		onsaved
	}: {
		ruleId?: string | null;
		initial: LivetvSeriesRuleInput;
		channels: LivetvChannel[];
		onClose: () => void;
		onsaved: () => void;
	} = $props();

	let d = $state<LivetvSeriesRuleInput>(
		untrack(() => structuredClone($state.snapshot(initial)) as LivetvSeriesRuleInput)
	);
	let busy = $state(false);
	let tried = $state(false);
	let preview = $state<LivetvSeriesRulePreview | null>(null);
	let previewError = $state('');
	const problem = $derived(ruleProblem(d));
	const mode = $derived(episodeMode(d));

	let timer: ReturnType<typeof setTimeout> | undefined;
	let gen = 0;
	$effect(() => {
		const snap = $state.snapshot(d) as LivetvSeriesRuleInput;
		clearTimeout(timer);
		if (ruleProblem(snap)) {
			preview = null;
			return;
		}
		timer = setTimeout(async () => {
			const mine = ++gen;
			try {
				const p = await api.previewLivetvSeriesRule(snap);
				if (mine === gen) {
					preview = p;
					previewError = '';
				}
			} catch (e) {
				if (mine === gen) previewError = errorText(e, 'The preview is unavailable.');
			}
		}, 400);
		return () => clearTimeout(timer);
	});

	async function save(e: SubmitEvent) {
		e.preventDefault();
		tried = true;
		if (problem) return;
		busy = true;
		try {
			const body = $state.snapshot(d) as LivetvSeriesRuleInput;
			if (ruleId) await api.updateLivetvSeriesRule(ruleId, body);
			else await api.createLivetvSeriesRule(body);
			toasts.show(ruleId ? 'Series rule saved' : `Recording ${d.title} from now on`);
			onsaved();
			onClose();
		} catch (err) {
			toasts.error('Could not save the series rule', err);
		} finally {
			busy = false;
		}
	}

	const minutes = (s: number) => Math.round(s / 60);
</script>

<Modal
	title={ruleId ? `Series rule: ${initial.title}` : 'New series rule'}
	{onClose}
	width="680px"
	sheet
>
	<form id="rule-form" class="form" onsubmit={save}>
		<div class="two">
			<label><span>Title</span><input class="input" bind:value={d.title} /></label>
			<label><span>Guide series</span><input class="input" bind:value={d.series_id} /></label>
		</div>

		<fieldset>
			<legend>Channels</legend>
			<div class="chips">
				{#each channels as c (c.id)}
					<button
						type="button"
						class="chip"
						aria-pressed={d.channel_ids.includes(c.id)}
						onclick={() => (d.channel_ids = toggled(d.channel_ids, c.id))}
					>
						{c.lcn != null ? `${c.lcn} ` : ''}{c.name}
					</button>
				{/each}
			</div>
			{#if channels.length === 0}<p class="muted">No enabled channels. Scan a tuner first.</p>{/if}
		</fieldset>

		<fieldset>
			<legend>Airs</legend>
			<div class="chips">
				{#each WEEKDAYS as w, i (w)}
					<button
						type="button"
						class="chip"
						aria-pressed={d.weekdays.includes(i)}
						onclick={() => (d.weekdays = toggled(d.weekdays, i).sort((a, b) => a - b))}
					>
						{w}
					</button>
				{/each}
			</div>
			<div class="row">
				<input
					class="input time"
					type="time"
					aria-label="From"
					value={d.window_start?.slice(0, 5) ?? ''}
					onchange={(e) => (d.window_start = e.currentTarget.value || null)}
				/>
				<span class="muted">to</span>
				<input
					class="input time"
					type="time"
					aria-label="To"
					value={d.window_end?.slice(0, 5) ?? ''}
					onchange={(e) => (d.window_end = e.currentTarget.value || null)}
				/>
				<span class="muted">{d.window_start && d.window_end ? '' : 'Any time'}</span>
			</div>
		</fieldset>

		<fieldset>
			<legend>Episodes</legend>
			<div class="chips">
				<button
					type="button"
					class="chip"
					aria-pressed={mode === 'new'}
					onclick={() => (d = withEpisodeMode(d, 'new'))}
				>
					New only
				</button>
				<button
					type="button"
					class="chip"
					aria-pressed={mode === 'all'}
					onclick={() => (d = withEpisodeMode(d, 'all'))}
				>
					Every episode
				</button>
				<button
					type="button"
					class="chip"
					aria-pressed={mode === 'season'}
					onclick={() => (d = withEpisodeMode(d, 'season'))}
				>
					From a season
				</button>
				{#if mode === 'season'}
					<input
						class="input num"
						type="number"
						min="1"
						aria-label="First season"
						value={d.min_season ?? 1}
						onchange={(e) => (d.min_season = Number(e.currentTarget.value) || 1)}
					/>
				{/if}
			</div>
		</fieldset>

		<fieldset>
			<legend>When every tuner is busy</legend>
			<div class="chips">
				{#each CLASH as c (c.id)}
					<button
						type="button"
						class="chip"
						aria-pressed={d.on_clash === c.id}
						onclick={() => (d.on_clash = c.id)}
					>
						{c.label}
					</button>
				{/each}
			</div>
		</fieldset>

		<div class="two">
			<fieldset>
				<legend>Keep</legend>
				<div class="row">
					<input
						class="input num"
						type="number"
						min="0"
						placeholder="All"
						aria-label="Episodes to keep"
						value={d.keep_count ?? ''}
						onchange={(e) =>
							(d.keep_count = e.currentTarget.value ? Number(e.currentTarget.value) : null)}
					/>
					<span class="muted">most recent</span>
					<button
						type="button"
						class="chip"
						aria-pressed={d.keep_until === 'watched'}
						onclick={() => (d.keep_until = d.keep_until === 'watched' ? null : 'watched')}
					>
						Until watched
					</button>
				</div>
			</fieldset>
			<fieldset>
				<legend>Padding</legend>
				<div class="row">
					<input
						class="input num"
						type="number"
						min="0"
						aria-label="Minutes before"
						value={minutes(d.padding_before_secs)}
						onchange={(e) => (d.padding_before_secs = Number(e.currentTarget.value) * 60)}
					/>
					<span class="muted">min before</span>
					<input
						class="input num"
						type="number"
						min="0"
						aria-label="Minutes after"
						value={minutes(d.padding_after_secs)}
						onchange={(e) => (d.padding_after_secs = Number(e.currentTarget.value) * 60)}
					/>
					<span class="muted">after</span>
				</div>
			</fieldset>
		</div>

		<section class="preview" aria-live="polite">
			<h3>What this records</h3>
			{#if previewError}
				<p class="err">{previewError}</p>
			{:else if !preview}
				<p class="muted">Fill in the rule to see the airings it picks up.</p>
			{:else if preview.clusters.length === 0}
				<p class="muted">Nothing in the current guide matches.</p>
			{:else}
				<p class="muted">
					{preview.would_record} to record, {preview.suppressed} repeat{preview.suppressed === 1
						? ''
						: 's'} skipped
				</p>
				<ul>
					{#each preview.clusters as cl (cl.label + cl.start_time)}
						<li>
							<strong>{cl.label}</strong>
							{#each cl.members as m (m.guide_id)}
								<span class={['member', { skip: m.action === 'skip' }]}>
									{dayLabel(m.start_time)}
									{clock(m.start_time)} on {m.channel_name}{m.action === 'skip' && m.reason
										? `, skipped: ${m.reason}`
										: ''}
								</span>
							{/each}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		{#if tried && problem}<p class="err" role="alert">{problem}</p>{/if}
	</form>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose}>Cancel</button>
		<button class="btn btn-primary" form="rule-form" disabled={busy}>
			{ruleId ? 'Save rule' : 'Create rule'}
		</button>
	{/snippet}
</Modal>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.two {
		display: flex;
		gap: 14px;
		flex-wrap: wrap;
	}
	.two > * {
		flex: 1 1 220px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	label > span,
	legend {
		font-size: var(--fs-sm);
		color: var(--text-md);
		margin-bottom: 6px;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.chip {
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
	}
	.chip[aria-pressed='true'] {
		background: var(--text-hi);
		border-color: var(--text-hi);
		color: var(--bg);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-top: 8px;
	}
	.time {
		width: 130px;
	}
	.num {
		width: 90px;
	}
	.preview {
		padding: 14px 16px;
		border-radius: var(--r3);
		background: var(--elev2);
	}
	.preview h3 {
		font-size: var(--fs-md);
		margin-bottom: 6px;
	}
	.preview ul {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.preview li {
		display: flex;
		flex-direction: column;
	}
	.member {
		font-size: var(--fs-sm);
	}
	.member.skip {
		color: var(--text-lo);
		text-decoration: line-through;
	}
	.err {
		color: var(--err);
	}
</style>
