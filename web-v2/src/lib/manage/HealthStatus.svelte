<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { ChatStatus } from '#lib/api/chat.js';
	import type { DevSnapshotStatus, JobCounts, SearchBackendStatus } from '#lib/api/ops.js';
	import type { NasHealthSnapshot, VisionHealthSnapshot } from '#lib/api/types.js';
	import { ManageCard, StatusPill, Confirm, toasts } from '@koblibs/ui';
	import { healthPill } from './health.js';
	import type { Settled } from './settle.js';
	import { stamp } from './time.js';
	import { formatBytes } from '#lib/media/format.js';
	import { link } from '#lib/shell/link.js';

	let {
		search,
		nas,
		vision,
		chat,
		jobs,
		dev
	}: {
		search: Settled<SearchBackendStatus>;
		nas: Settled<NasHealthSnapshot>;
		vision: Settled<VisionHealthSnapshot>;
		chat: Settled<ChatStatus>;
		jobs: JobCounts;
		dev: Settled<DevSnapshotStatus | undefined>;
	} = $props();

	let busy = $state(false);
	let clearingDev = $state(false);

	const COUNTS: [keyof SearchBackendStatus, string][] = [
		['book_count', 'Books'],
		['author_count', 'Authors'],
		['series_count', 'Series'],
		['movie_count', 'Movies'],
		['tv_show_count', 'Shows'],
		['tv_episode_count', 'Episodes'],
		['person_count', 'People'],
		['embedded_document_count', 'Embedded']
	];

	async function saveDev() {
		busy = true;
		try {
			const r = await api.saveDevSnapshot();
			toasts.show(`Snapshot saved: ${r.books_count} books, ${r.files_count} files`);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not save the snapshot', e);
		} finally {
			busy = false;
		}
	}
</script>

<div class="grid">
	<ManageCard title="Search">
		{#if !search.ok}
			<StatusPill label="Can't check" tone="bad" />
			<p class="err">{search.error}</p>
		{:else}
			{const s = $derived(search.value)}
			<StatusPill
				label={s.connected ? 'Connected' : 'Not connected'}
				tone={s.connected ? 'ok' : 'bad'}
			/>
			<p class="muted mono">{s.backend_type} · {s.url}</p>
			{#if s.error}<p class="err">{s.error}</p>{/if}
			<dl>
				{#each COUNTS as [k, label] (k)}
					{const n = $derived(s[k])}{#if typeof n === 'number'}<dt>{label}</dt>
						<dd>{n.toLocaleString()}</dd>{/if}
				{/each}
			</dl>
		{/if}
	</ManageCard>

	<ManageCard title="Jobs">
		{const tone = $derived(jobs.failed ? 'bad' : jobs.running ? 'busy' : 'ok')}
		<StatusPill
			label={jobs.failed
				? `${jobs.failed} failed`
				: jobs.running
					? `${jobs.running} running`
					: 'All quiet'}
			{tone}
		/>
		<dl>
			<dt>Running</dt>
			<dd>{jobs.running}</dd>
			<dt>Waiting</dt>
			<dd>{jobs.pending}</dd>
			<dt>Retrying</dt>
			<dd>{jobs.retrying}</dd>
			<dt>Failed</dt>
			<dd>{jobs.failed}</dd>
			<dt>Done</dt>
			<dd>{jobs.completed}</dd>
		</dl>
		<div class="btns">
			<a class="btn btn-quiet btn-sm" href={link('/manage/activity')}>Open jobs</a>
		</div>
	</ManageCard>

	<ManageCard title="Network storage">
		{#if !nas.ok}
			<StatusPill label="Can't check" tone="bad" />
			<p class="err">{nas.error}</p>
		{:else}
			{const p = $derived(healthPill(nas.value.status))}
			<StatusPill label={p.label} tone={p.tone} />
			<p class="muted">
				{nas.value.reconnects_last_hour} reconnect{nas.value.reconnects_last_hour === 1 ? '' : 's'} in
				the last hour
			</p>
			{#if nas.value.note}<p class="muted">{nas.value.note}</p>{/if}
		{/if}
	</ManageCard>

	<ManageCard title="Intro and credits detection">
		{#if !vision.ok}
			<StatusPill label="Can't check" tone="bad" />
			<p class="err">{vision.error}</p>
		{:else}
			{const p = $derived(healthPill(vision.value.status))}
			<StatusPill label={p.label} tone={p.tone} />
			<p class="muted">
				{vision.value.ok} of {vision.value.attempted} recent checks worked{vision.value.failed
					? `, ${vision.value.failed} failed`
					: ''}
			</p>
			{#if vision.value.last_error}<p class="err">{vision.value.last_error}</p>{/if}
			{#if vision.value.note}<p class="muted">{vision.value.note}</p>{/if}
		{/if}
	</ManageCard>

	<ManageCard title="Assistant">
		{#if !chat.ok}
			<StatusPill label="Can't check" tone="bad" />
			<p class="err">{chat.error}</p>
		{:else}
			{const c = $derived(chat.value)}
			<StatusPill
				label={c.enabled ? 'On' : c.configured ? 'Off' : 'Not set up'}
				tone={c.enabled ? 'ok' : 'quiet'}
			/>
			{#if c.provider || c.model}<p class="muted mono">
					{[c.provider, c.model].filter(Boolean).join(' / ')}
				</p>{/if}
		{/if}
	</ManageCard>

	{#if dev.ok && dev.value?.dev_mode}
		{const d = $derived(dev.value)}
		<ManageCard title="Dev snapshot">
			<StatusPill label={d.exists ? 'Saved' : 'None saved'} tone={d.exists ? 'ok' : 'quiet'} />
			<p class="muted">
				The library state a dev server restores on start when DEV_AUTO_RESTORE=1 is set. Stored at
				config/dev-snapshot.tar.gz.
			</p>
			{#if d.exists}<p class="muted">
					{[d.size ? formatBytes(d.size) : null, d.created_at ? stamp(d.created_at) : null]
						.filter(Boolean)
						.join(' · ')}
				</p>{/if}
			<div class="btns">
				<button class="btn btn-quiet btn-sm" disabled={busy} onclick={saveDev}>
					{d.exists ? 'Replace with current library' : 'Save current library'}
				</button>
				{#if d.exists}<button
						class="btn btn-quiet btn-sm danger"
						disabled={busy}
						onclick={() => (clearingDev = true)}
					>
						Delete snapshot
					</button>{/if}
			</div>
		</ManageCard>
	{:else if !dev.ok}
		<ManageCard title="Dev snapshot"><p class="err">{dev.error}</p></ManageCard>
	{/if}
</div>

{#if clearingDev}
	<Confirm
		title="Delete the dev snapshot?"
		message="The dev server will start from an empty library next time unless you save a new one."
		onCancel={() => (clearingDev = false)}
		onConfirm={async () => {
			await api.deleteDevSnapshot();
			clearingDev = false;
			toasts.show('Dev snapshot deleted');
			await invalidateAll();
		}}
	/>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: 16px;
		align-items: start;
	}
	.grid :global(.pill) {
		align-self: flex-start;
	}
	dl {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 4px 16px;
		margin: 0;
		font-size: var(--fs-sm);
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
	.mono {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		overflow-wrap: anywhere;
	}
	.err {
		color: var(--err);
		overflow-wrap: anywhere;
	}
	.muted {
		font-size: var(--fs-sm);
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.danger {
		color: var(--err);
	}
</style>
