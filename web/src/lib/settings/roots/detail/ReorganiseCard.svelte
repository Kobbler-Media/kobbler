<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { triggerMediaRootReorganize } from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { toasts, Confirm, SectionCard, SettingRow, Switch, errorText } from '@koblibs/ui';
	import { followLiveJob } from './live.js';
	import { clashCount, reorgLine, reorgSummary, type ReorgSummary } from './reorganize.js';

	let { root }: { root: MediaRoot } = $props();

	let unconfirmed = $state(false);
	let running = $state<'' | 'preview' | 'run'>('');
	let result = $state<{ preview: boolean; summary: ReorgSummary } | null>(null);
	let failed = $state('');
	let asking = $state(false);

	async function go(preview: boolean) {
		running = preview ? 'preview' : 'run';
		failed = '';
		result = null;
		try {
			const { job_id } = await triggerMediaRootReorganize(root.id, preview, unconfirmed);
			const job = await followLiveJob(job_id);
			if (job.status === 'failed') {
				failed = job.error ?? 'The reorganise job failed.';
				toasts.error(preview ? 'Preview failed' : 'Reorganise failed', new Error(failed));
				return;
			}
			result = { preview, summary: reorgSummary(job.result, root.path) };
			if (!preview) {
				toasts.show('Files reorganised');
				await invalidateAll();
			}
		} catch (e) {
			failed = errorText(e, 'That did not work.');
			toasts.error(preview ? 'Could not preview the changes' : 'Could not reorganise the files', e);
		} finally {
			running = '';
		}
	}
</script>

<SectionCard
	id="root-reorganise"
	title="Reorganise files"
	help="Rename and move files on disk so they match the naming template."
>
	<SettingRow
		label="Include files not yet confirmed"
		help="Also move files that are ready to add or have several possible matches."
	>
		<Switch
			checked={unconfirmed}
			label="Include files not yet confirmed"
			disabled={!!running}
			onchange={(v) => (unconfirmed = v)}
		/>
	</SettingRow>

	{#if running}
		<p class="status" role="status">
			{running === 'preview' ? 'Working out what would move…' : 'Moving files…'}
		</p>
	{:else if failed}
		<p class="err" role="alert">{failed}</p>
	{:else if result}
		{const s = $derived(result.summary)}
		<p class="status" role="status">{reorgLine(s, result.preview)}</p>
		{#if result.preview && clashCount(s)}
			<p class="err">
				{clashCount(s)} files would get the same name, and the last one moved would replace the others
				on disk. Fix their matches before you reorganise.
			</p>
		{/if}
		{#if result.preview && s.moves.length}
			<ul class="moves">
				{#each s.moves as m (m.from)}
					<li class={{ unconfirmed: m.unconfirmed, clash: m.clash }}>
						<span class="from">{m.from}</span>
						<ArrowRight size={16} aria-label="becomes" />
						<span class="to">{m.to}</span>
					</li>
				{/each}
			</ul>
			{#if s.truncated}<p class="muted note">
					Showing the first {s.moves.length} of {s.renamed + s.unconfirmed}.
				</p>{/if}
		{/if}
	{/if}

	{#snippet footer()}
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			disabled={!!running}
			onclick={() => go(true)}
		>
			{running === 'preview' ? 'Previewing…' : 'Preview changes'}
		</button>
		<button
			type="button"
			class="btn btn-primary btn-sm"
			disabled={!!running}
			onclick={() => (asking = true)}
		>
			{running === 'run' ? 'Reorganising…' : 'Reorganise now'}
		</button>
	{/snippet}
</SectionCard>

{#if asking}
	<Confirm
		title="Reorganise {root.name || 'this folder'}?"
		message="Files on disk are renamed and moved to match the naming template{unconfirmed
			? ', including files not yet confirmed'
			: ''}. Other apps that point at the old paths will lose track of them."
		confirmLabel="Reorganise"
		danger={false}
		onCancel={() => (asking = false)}
		onConfirm={() => {
			asking = false;
			void go(false);
		}}
	/>
{/if}

<style>
	.status {
		margin: 12px 0 4px;
		font-weight: 600;
	}
	.err {
		color: var(--err);
		margin: 12px 0 4px;
	}
	.moves {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		max-height: 420px;
		overflow: auto;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
	}
	.moves li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		padding: 8px 12px;
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		border-top: 1px solid var(--line-soft);
	}
	.moves li:first-child {
		border-top: 0;
	}
	.moves :global(svg) {
		flex: none;
		color: var(--text-lo);
	}
	.from {
		color: var(--text-lo);
		overflow-wrap: anywhere;
	}
	.to {
		color: var(--text-hi);
		overflow-wrap: anywhere;
	}
	.unconfirmed .to {
		color: var(--acc-wanted);
	}
	.clash .to {
		color: var(--err);
	}
	.note {
		margin-top: 6px;
		font-size: var(--fs-sm);
	}
</style>
