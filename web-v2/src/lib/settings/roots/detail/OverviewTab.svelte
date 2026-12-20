<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import {
		deleteMediaRoot,
		setDefaultMediaRoot,
		triggerMediaRootScan,
		updateMediaRoot
	} from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { topicHref } from '#lib/settings/places.js';
	import { toasts, ActionRow, SectionCard, SettingRow, Switch } from '@koblibs/ui';
	import { TYPE_LABEL, plural, rootState, statItems, type MatchStatus } from './labels.js';
	import { since } from './time.js';
	import RootSettings from './RootSettings.svelte';

	let { root, onfilter }: { root: MediaRoot; onfilter: (s: MatchStatus) => void } = $props();

	const items = $derived(statItems(root.stats));
	const total = $derived(root.stats?.total_files ?? 0);
	const health = $derived(rootState(root));
	let busy = $state('');

	async function toggle(key: string, fn: () => Promise<unknown>, done: string, failed: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = '';
		}
	}
</script>

<SectionCard
	id="root-files"
	title="Files"
	help={root.last_scan_at ? `Last scanned ${since(root.last_scan_at)}.` : 'Not scanned yet.'}
>
	{#if health === 'unavailable'}
		<p class="alert">
			The folder can't be reached right now. Scanning and imports pause and pick up again on their
			own when it comes back.
			{#if root.deferred_ingest_count > 0}{plural(root.deferred_ingest_count, 'download')}
				{root.deferred_ingest_count === 1 ? 'is' : 'are'} waiting for it.{/if}
		</p>
	{:else if health === 'error' && root.scan_error}
		<p class="alert">The last scan failed: {root.scan_error}</p>
	{/if}
	{#if total > 0}
		<p class="total">{plural(total, 'file')}</p>
		<div class="bar" aria-hidden="true">
			{#each items as it (it.status)}<span class="seg {it.tone}" style:flex-grow={it.count}
				></span>{/each}
		</div>
		<ul class="legend">
			{#each items as it (it.status)}
				<li>
					<button type="button" class="leg" onclick={() => onfilter(it.status)}>
						<span class="dot {it.tone}"></span><span>{it.label}</span><span class="n">
							{it.count.toLocaleString()}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">No files found in this folder yet. Run a scan to look again.</p>
	{/if}
</SectionCard>

<SectionCard id="root-actions" title="Folder">
	<ActionRow
		label="Scan now"
		help="Look for new, changed and removed files."
		button="Scan"
		disabled={!root.enabled}
		run={async () => {
			await triggerMediaRootScan(root.id);
			return 'Scan started. The counts update when it finishes.';
		}}
	/>
	<SettingRow label="Turned on" help="When off, kobbler stops scanning and watching this folder.">
		<Switch
			checked={root.enabled}
			label="Turned on"
			disabled={busy === 'enabled'}
			onchange={(v) =>
				toggle(
					'enabled',
					() => updateMediaRoot(root.id, { enabled: v }),
					v ? 'Folder turned on' : 'Folder turned off',
					'Could not change the folder'
				)}
		/>
	</SettingRow>
	<SettingRow
		label="Default folder for {TYPE_LABEL[root.media_type].toLowerCase()}"
		help="New downloads and uploads of this type land here."
	>
		<Switch
			checked={root.is_default}
			label="Default folder"
			disabled={busy === 'default'}
			onchange={(v) =>
				toggle(
					'default',
					() =>
						v ? setDefaultMediaRoot(root.id) : updateMediaRoot(root.id, { is_default: false }),
					v ? 'Now the default folder' : 'No longer the default folder',
					'Could not change the default folder'
				)}
		/>
	</SettingRow>
</SectionCard>

<RootSettings {root} />

<SectionCard id="root-remove" title="Remove this folder">
	<ActionRow
		label="Remove from kobbler"
		help="Takes everything kobbler added from this folder out of the library. Files on disk are not touched."
		button="Remove"
		danger
		confirm={{
			title: `Remove ${root.name || 'this folder'}?`,
			message:
				'Every title kobbler added from this folder leaves the library. The files on disk stay where they are. This cannot be undone.',
			confirmLabel: 'Remove folder'
		}}
		run={async () => {
			await deleteMediaRoot(root.id);
			toasts.show(`Removing ${root.name || 'the folder'}`);
			await goto(topicHref('library', 'roots'));
		}}
	/>
</SectionCard>

<style>
	.alert {
		color: var(--err);
		margin: 4px 0 12px;
	}
	.total {
		font-weight: 600;
		margin: 4px 0 10px;
	}
	.bar {
		display: flex;
		height: 10px;
		border-radius: var(--pill);
		overflow: hidden;
		background: var(--elev2);
		gap: 2px;
	}
	.seg {
		flex-basis: 0;
		min-width: 4px;
		background: currentColor;
	}
	.legend {
		list-style: none;
		margin: 12px 0 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 8px;
	}
	.leg {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		padding: 0 12px;
		border-radius: var(--pill);
		color: var(--text-md);
	}
	.leg:hover {
		background: var(--elev2);
		color: var(--text-hi);
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: currentColor;
	}
	.n {
		font-weight: 650;
		color: var(--text-hi);
	}
	.ok {
		color: var(--ok);
	}
	.want {
		color: var(--acc-wanted);
	}
	.busy {
		color: var(--acc-down);
	}
	.bad {
		color: var(--err);
	}
	.quiet {
		color: var(--text-xlo);
	}
</style>
