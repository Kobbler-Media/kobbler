<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { SectionCard, SettingRow, toasts, type FieldDef } from '@koblibs/ui';
	import { updateMediaRoot } from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import SettingField from '../../SettingField.svelte';
	import FolderBrowser from '../FolderBrowser.svelte';

	let { root }: { root: MediaRoot } = $props();

	const FIELDS: FieldDef<keyof MediaRoot & string>[] = [
		{
			key: 'name',
			label: 'Name',
			help: 'Shown in Settings and when picking where something goes.',
			kind: 'text'
		},
		{
			key: 'auto_add',
			label: 'Add new files on their own',
			help: 'Off: new files wait under Ready to add until you add them.',
			kind: 'toggle'
		},
		{
			key: 'max_concurrent_io',
			label: 'Heavy jobs at once',
			help: 'How many thumbnail, analysis and extract jobs read from this folder together. 1 for a slow network share, 2 to 4 for a fast one, more for local SSDs.',
			kind: 'number',
			min: 1,
			max: 16,
			step: 1
		},
		{
			key: 'scan_interval_seconds',
			label: 'Full rescan every',
			help: 'A safety net for files changed outside kobbler. Empty uses the server default.',
			kind: 'number',
			min: 60,
			max: 86400,
			step: 1,
			unit: 'seconds',
			placeholder: 'Default',
			clear_as: 0
		}
	];

	let browsing = $state(false);

	async function save(patch: Record<string, unknown>) {
		await updateMediaRoot(root.id, patch);
		await invalidateAll();
	}

	async function move(path: string) {
		browsing = false;
		if (path === root.path) return;
		try {
			await save({ path });
			toasts.show('Folder changed');
		} catch (e) {
			toasts.error('Could not change the folder', e);
		}
	}
</script>

<SectionCard id="root-settings" title="Settings">
	<SettingRow label="Folder" help="Where the files live on the server.">
		<code class="path" title={root.path}><bdi>{root.path}</bdi></code>
		<button type="button" class="btn btn-quiet btn-sm" onclick={() => (browsing = true)}>
			Change
		</button>
	</SettingRow>
	{#each FIELDS as f (f.key)}<SettingField field={f} raw={root[f.key]} {save} />{/each}
</SectionCard>

{#if browsing}
	<FolderBrowser path={root.path} oncancel={() => (browsing = false)} onpick={move} />
{/if}

<style>
	.path {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		direction: rtl;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
</style>
