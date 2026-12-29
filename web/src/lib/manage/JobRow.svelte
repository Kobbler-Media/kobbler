<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import * as api from '#lib/api/index.js';
	import type { Job } from '#lib/api/types.js';
	import Row from './Row.svelte';
	import MoreMenu from './MoreMenu.svelte';
	import RetryButton from './RetryButton.svelte';
	import { StatusPill, toasts } from '@koblibs/ui';
	import { isActive, jobPill, jobTitle, jobTypeNote, resultSummary } from './jobs.js';
	import { entityHref, entityLabel } from './entity.js';
	import { ago, stamp } from './time.js';
	import { joinMeta } from '#lib/media/format.js';
	import { prettyJson } from './diff.js';

	let { job, onChanged }: { job: Job; onChanged: () => void } = $props();
	let details = $state(false);
	let busy = $state(false);

	const sp = $derived(jobPill(job.status, job.progress));
	const href = $derived(entityHref(job.entity_type, job.entity_id));
	const summary = $derived(resultSummary(job.result));

	async function act(fn: () => Promise<unknown>, done: string, failed: string) {
		busy = true;
		try {
			await fn();
			toasts.show(done);
			onChanged();
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = false;
		}
	}
</script>

<Row
	title={jobTitle(job)}
	{href}
	sub={joinMeta(
		job.display?.subtitle,
		jobTypeNote(job),
		job.entity_type && href ? entityLabel(job.entity_type) : null,
		job.scheduled ? 'Routine' : null,
		ago(job.completed_at ?? job.started_at ?? job.created_at)
	)}
	art={job.display?.image_url}
	noArt={!job.display?.image_url}
	tone={job.status === 'failed' ? 'bad' : undefined}
>
	{#if job.status === 'running' && job.progress}
		<div
			class="bar"
			role="progressbar"
			aria-label="Progress"
			aria-valuenow={Math.round(job.progress)}
			aria-valuemin={0}
			aria-valuemax={100}
		>
			<span style:width="{job.progress}%"></span>
		</div>
	{/if}
	{#if job.error}<div class={['error', { short: !details }]}>{job.error}</div>{:else if summary}<div
			class="muted"
		>
			{summary}
		</div>{/if}
	{#if details}
		<dl>
			<dt>Queued</dt>
			<dd>{stamp(job.created_at)}</dd>
			{#if job.started_at}<dt>Started</dt>
				<dd>{stamp(job.started_at)}</dd>{/if}
			{#if job.completed_at}<dt>Finished</dt>
				<dd>{stamp(job.completed_at)}</dd>{/if}
		</dl>
		{#if Object.keys(job.payload ?? {}).length}<pre>{prettyJson(job.payload)}</pre>{/if}
		{#if job.result}<pre>{prettyJson(job.result)}</pre>{/if}
	{/if}
	{#snippet pill()}<StatusPill label={sp.label} tone={sp.tone} />{/snippet}
	{#snippet actions()}
		{#if auth.canManage && isActive(job.status)}
			<button
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() =>
					act(() => api.cancelJob(job.id), 'Job cancelled', 'Could not cancel the job')}
			>
				Cancel
			</button>
		{:else if auth.canManage && job.status === 'failed'}
			<RetryButton
				label="Retry"
				disabled={busy}
				onclick={() =>
					act(() => api.retryJob(job.id), 'Job queued again', 'Could not retry the job')}
			/>
		{/if}
		<MoreMenu label="More for {jobTitle(job)}" disabled={busy}>
			<button role="menuitem" onclick={() => (details = !details)}>
				{details ? 'Hide details' : 'Show details'}
			</button>
			{#if href}<a role="menuitem" {href}>
					Open {entityLabel(job.entity_type ?? '').toLowerCase()}
				</a>{/if}
			{#if !isActive(job.status) && auth.isAdmin}
				<hr />
				<button
					role="menuitem"
					class="danger"
					onclick={() =>
						act(() => api.deleteJob(job.id), 'Removed from the list', 'Could not remove the job')}
				>
					Remove from list
				</button>
			{/if}
		</MoreMenu>
	{/snippet}
</Row>

<style>
	.bar {
		height: 4px;
		margin: 6px 0 2px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
		max-width: 420px;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-down);
	}
	.error {
		color: var(--err);
		overflow-wrap: anywhere;
	}
	.error.short {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 2px 14px;
		margin: 8px 0;
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
	}
	pre {
		margin: 6px 0 0;
		padding: 10px 12px;
		border-radius: var(--r2);
		background: var(--elev1);
		font-size: var(--fs-xs);
		overflow: auto;
		max-height: 320px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
