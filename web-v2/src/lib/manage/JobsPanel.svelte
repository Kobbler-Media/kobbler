<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { EmptyState, StatusPill, Confirm, toasts } from '@koblibs/ui';
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import * as api from '#lib/api/index.js';
	import type { JobEvent } from '#lib/api/types.js';
	import type { JobCounts, JobsResponse } from '#lib/api/ops.js';
	import Segmented from './Segmented.svelte';
	import Rows from './Rows.svelte';
	import JobRow from './JobRow.svelte';
	import { applyJobEvents, groupJobs, jobPill, JOBS_PAGE } from './jobs.js';
	import { setQuery } from './query.js';
	import { on, off, onReconnect, offReconnect } from '#lib/state/events.svelte.js';

	let {
		jobs: res,
		counts,
		page,
		status,
		routine
	}: {
		jobs: JobsResponse;
		counts: JobCounts;
		page: number;
		status: string;
		routine: boolean;
	} = $props();

	let jobs = $derived(res.jobs);
	let openGroups = $state<string[]>([]);
	let clearing = $state(false);

	const groups = $derived(groupJobs(jobs));
	const pages = $derived(Math.max(1, Math.ceil(res.total / JOBS_PAGE)));

	let buffer: JobEvent[] = [];
	let timer: ReturnType<typeof setTimeout> | undefined;
	const onJob = (e: JobEvent) => {
		buffer.push(e);
		timer ??= setTimeout(() => {
			jobs = applyJobEvents(jobs, buffer, {
				status: status || undefined,
				routine,
				firstPage: page === 0
			});
			buffer = [];
			timer = undefined;
		}, 300);
	};
	const refresh = () => void invalidateAll();
	on('job', onJob);
	on('jobs_resync', refresh);
	const resync = onReconnect(refresh);
	onDestroy(() => {
		off('job', onJob);
		off('jobs_resync', refresh);
		offReconnect(resync);
		clearTimeout(timer);
	});

	const toggle = (k: string) =>
		(openGroups = openGroups.includes(k) ? openGroups.filter((x) => x !== k) : [...openGroups, k]);
</script>

<div class="bar">
	<Segmented
		label="Job status"
		value={status}
		onchange={(s) => setQuery({ status: s || null, page: null })}
		options={[
			{ id: '', label: 'All' },
			{ id: 'running', label: 'Running', count: counts.running },
			{ id: 'pending', label: 'Waiting', count: counts.pending },
			{ id: 'failed', label: 'Failed', count: counts.failed },
			{ id: 'completed', label: 'Done', count: counts.completed }
		]}
	/>
	<div class="right">
		<label class="check">
			<input
				type="checkbox"
				checked={routine}
				onchange={(e) => setQuery({ routine: e.currentTarget.checked ? '1' : null, page: null })}
			/> Show routine jobs
		</label>
		{#if auth.isAdmin}<button
				class="btn btn-quiet btn-sm"
				disabled={clearing || !(counts.completed + counts.failed)}
				onclick={() => (clearing = true)}
			>
				Clear finished
			</button>{/if}
	</div>
</div>

{#if groups.length === 0}
	<EmptyState
		title={status ? 'No jobs with that status' : 'No jobs yet'}
		detail={status
			? 'Pick another status above.'
			: 'Scans, imports and analysis show up here while they run.'}
	/>
{:else}
	<div class="list">
		<Rows label="Jobs">
			{#each groups as g (g.key)}
				{#if g.jobs.length === 1}
					<JobRow job={g.jobs[0]} onChanged={refresh} />
				{:else}
					{@const sp = jobPill(g.status)}
					<li class="group">
						<button
							class="head"
							aria-expanded={openGroups.includes(g.key)}
							onclick={() => toggle(g.key)}
						>
							<ChevronRight size={18} class="chev" />
							<span class="t">{g.label}</span>
							<span class="muted">
								{g.jobs.length} steps · {g.done} done{g.failed ? ` · ${g.failed} failed` : ''}
							</span>
							<StatusPill label={sp.label} tone={sp.tone} />
						</button>
						{#if openGroups.includes(g.key)}
							<ul class="kids">
								{#each g.jobs as j (j.id)}<JobRow job={j} onChanged={refresh} />{/each}
							</ul>
						{/if}
					</li>
				{/if}
			{/each}
		</Rows>
	</div>
	{#if pages > 1}
		<nav class="pager" aria-label="Pages">
			<button
				class="btn btn-quiet btn-sm"
				disabled={page === 0}
				onclick={() => setQuery({ page: page - 1 ? String(page - 1) : null })}
			>
				Previous
			</button>
			<span class="muted">Page {page + 1} of {pages}</span>
			<button
				class="btn btn-quiet btn-sm"
				disabled={page >= pages - 1}
				onclick={() => setQuery({ page: String(page + 1) })}
			>
				Next
			</button>
		</nav>
	{/if}
{/if}

{#if clearing}
	<Confirm
		title="Clear finished jobs?"
		message="Done and failed jobs leave the list. Running and waiting jobs stay."
		confirmLabel="Clear"
		onCancel={() => (clearing = false)}
		onConfirm={async () => {
			const r = await api.deleteCompletedJobs();
			clearing = false;
			toasts.show(
				r.deleted ? `Cleared ${r.deleted} job${r.deleted === 1 ? '' : 's'}` : 'Nothing to clear'
			);
			await invalidateAll();
		}}
	/>
{/if}

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 12px;
		align-items: center;
	}
	.right {
		display: flex;
		gap: 12px;
		align-items: center;
		flex-wrap: wrap;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.check input {
		width: 18px;
		height: 18px;
		accent-color: var(--action);
	}
	.list {
		margin-top: 20px;
	}
	.group {
		border-bottom: 1px solid var(--line-soft);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 56px;
		padding: 8px 12px;
		text-align: left;
		flex-wrap: wrap;
	}
	.head:hover {
		background: color-mix(in srgb, var(--elev1) 70%, transparent);
	}
	.head :global(.chev) {
		transition: transform 0.15s var(--ease);
	}
	.head[aria-expanded='true'] :global(.chev) {
		transform: rotate(90deg);
	}
	.t {
		font-weight: 600;
		margin-right: auto;
	}
	.muted {
		font-size: var(--fs-sm);
	}
	.kids {
		list-style: none;
		margin: 0 0 0 24px;
		padding: 0;
		border-left: 2px solid var(--line-soft);
	}
	.pager {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 16px;
		margin-top: 20px;
	}
</style>
