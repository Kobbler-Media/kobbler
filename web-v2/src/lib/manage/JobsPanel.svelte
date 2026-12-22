<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { EmptyState, StatusPill, Confirm, toasts } from '@koblibs/ui';
	import { onDestroy } from 'svelte';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import * as api from '#lib/api/index.js';
	import type { JobEvent } from '#lib/api/types.js';
	import type { JobCounts, JobsResponse } from '#lib/api/ops.js';
	import Segmented from './Segmented.svelte';
	import Rows from './Rows.svelte';
	import JobRow from './JobRow.svelte';
	import MoreMenu from './MoreMenu.svelte';
	import Endless from '#lib/ui/Endless.svelte';
	import { applyJobEvents, groupJobs, jobPill, mergeJobs, JOBS_PAGE } from './jobs.js';
	import { setQuery } from './query.js';
	import { on, off, onReconnect, offReconnect } from '#lib/state/events.svelte.js';

	let {
		jobs: res,
		counts: firstCounts,
		status,
		routine
	}: {
		jobs: JobsResponse;
		counts: JobCounts;
		status: string;
		routine: boolean;
	} = $props();

	let jobs = $derived(res.jobs);
	let counts = $derived(firstCounts);
	let asked = $derived(JOBS_PAGE);
	// The server's total ignores the status filter, so a short page is what marks the end.
	let done = $derived(res.jobs.length < JOBS_PAGE);
	let openGroups = $state<string[]>([]);
	let clearing = $state(false);

	const groups = $derived(groupJobs(jobs));

	let buffer: JobEvent[] = [];
	let timer: ReturnType<typeof setTimeout> | undefined;
	const onJob = (e: JobEvent) => {
		buffer.push(e);
		timer ??= setTimeout(() => {
			jobs = applyJobEvents(jobs, buffer, {
				status: status || undefined,
				routine,
				firstPage: true
			});
			buffer = [];
			timer = undefined;
		}, 300);
	};
	const list = (limit: number, offset: number) =>
		api.getJobs({ limit, offset, status: status || undefined, exclude_routine: !routine });

	async function more() {
		const next = await list(JOBS_PAGE, asked);
		asked += JOBS_PAGE;
		done = next.jobs.length < JOBS_PAGE;
		jobs = mergeJobs(jobs, next.jobs);
	}

	/** Everything loaded so far again, so the page stays where it was scrolled to. */
	async function refresh() {
		try {
			const [next, n] = await Promise.all([list(asked, 0), api.getJobCounts()]);
			jobs = next.jobs;
			done = next.jobs.length < asked;
			counts = n;
		} catch (e) {
			toasts.error('Could not refresh the jobs', e);
		}
	}
	on('job', onJob);
	on('jobs_resync', refresh);
	const resync = onReconnect(refresh);
	onDestroy(() => {
		off('job', onJob);
		off('jobs_resync', refresh);
		offReconnect(resync);
		clearTimeout(timer);
	});

	const toggleRoutine = () => setQuery({ routine: routine ? null : '1' });
	const toggle = (k: string) =>
		(openGroups = openGroups.includes(k) ? openGroups.filter((x) => x !== k) : [...openGroups, k]);
</script>

<div class="bar">
	<Segmented
		label="Job status"
		value={status}
		onchange={(s) => setQuery({ status: s || null })}
		options={[
			{ id: '', label: 'All' },
			{ id: 'running', label: 'Running', count: counts.running },
			{ id: 'pending', label: 'Waiting', count: counts.pending },
			{ id: 'failed', label: 'Failed', count: counts.failed },
			{ id: 'completed', label: 'Done', count: counts.completed }
		]}
	/>
	<div class="right wide">
		<label class="check">
			<input type="checkbox" checked={routine} onchange={toggleRoutine} /> Show routine jobs
		</label>
		{#if auth.isAdmin}<button
				class="btn btn-quiet btn-sm"
				disabled={clearing || !(counts.completed + counts.failed)}
				onclick={() => (clearing = true)}
			>
				Clear finished
			</button>{/if}
	</div>
	<div class="phone">
		<MoreMenu label="Job options">
			<button role="menuitemcheckbox" aria-checked={routine} onclick={toggleRoutine}>
				{routine ? 'Hide routine jobs' : 'Show routine jobs'}
			</button>
			{#if auth.isAdmin}
				<button
					role="menuitem"
					disabled={!(counts.completed + counts.failed)}
					onclick={() => (clearing = true)}
				>
					Clear finished…
				</button>
			{/if}
		</MoreMenu>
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
					{const sp = $derived(jobPill(g.status))}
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
	<Endless {more} {done} />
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
			await refresh();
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
	.phone {
		display: none;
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
		margin-top: 16px;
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
	@media (max-width: 699px) {
		.bar {
			flex-wrap: nowrap;
			gap: 4px;
		}
		.bar > :global(.seg) {
			flex: 1;
			min-width: 0;
			margin-right: 0;
		}
		.wide {
			display: none;
		}
		.phone {
			display: block;
			flex: none;
		}
		.list {
			margin-top: 10px;
		}
		.head {
			padding: 8px 0;
			gap: 4px 8px;
		}
		.kids {
			margin-left: 8px;
			padding-left: 10px;
		}
	}
</style>
