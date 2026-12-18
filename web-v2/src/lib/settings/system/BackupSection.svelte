<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { getBackupUrl, triggerOrphanCleanup, type RestoreResult } from '#lib/api/ops.js';
	import { advanced, ActionRow, SectionCard, SettingRow, Switch, toasts } from '@koblibs/ui';
	import { looksLikeBackup, restoreLine } from './backup.js';
	import RestoreDialog from './RestoreDialog.svelte';

	let includeBlobs = $state(false);
	let file = $state<File | null>(null);
	let fileError = $state('');
	let confirming = $state(false);
	let result = $state<RestoreResult | null>(null);
	let input = $state<HTMLInputElement>();

	const href = $derived(getBackupUrl(advanced.on && includeBlobs));

	function pick(f: File | undefined) {
		result = null;
		file = f ?? null;
		fileError =
			f && !looksLikeBackup(f.name)
				? 'That is not a kobbler backup. Backups are .tar.gz files.'
				: '';
	}

	function done(r: RestoreResult) {
		confirming = false;
		result = r;
		file = null;
		if (input) input.value = '';
		toasts.show('Backup restored');
	}

	async function cleanup(): Promise<string> {
		const r = await triggerOrphanCleanup();
		return `Cleanup started in the background. Unused images, covers and book folders are removed as it runs.${advanced.on ? ` Job ${r.job_id}` : ''}`;
	}
</script>

<SectionCard {...section('backup')}>
	<SettingRow
		label="Download a backup"
		help="Builds the backup now and downloads it as one file. Large libraries take a while to start."
	>
		<a class="btn btn-quiet btn-sm" {href} download>Download</a>
	</SettingRow>
	{#if advanced.on}
		<SettingRow
			label="Include Kobo request captures"
			help="Adds the saved Kobo proxy request and response bodies. Can make the backup much larger."
		>
			<Switch
				checked={includeBlobs}
				label="Include Kobo request captures"
				onchange={(v) => (includeBlobs = v)}
			/>
		</SettingRow>
	{/if}
	<SettingRow
		label="Restore from a backup"
		help={file ? `${file.name} selected` : 'Replaces everything on this server with a backup file.'}
		error={fileError}
	>
		<label class="btn btn-quiet btn-sm file">
			Choose file
			<input
				bind:this={input}
				type="file"
				accept=".tar.gz,.tgz,application/gzip"
				onchange={(e) => pick(e.currentTarget.files?.[0])}
			/>
		</label>
		<button
			class="btn btn-sm danger"
			disabled={!file || !!fileError}
			onclick={() => (confirming = true)}
		>
			Restore…
		</button>
	</SettingRow>
	{#if result}
		<div class="result" role="status">
			<p>{restoreLine(result)}</p>
			<button class="btn btn-quiet btn-sm" onclick={() => location.reload()}>Reload kobbler</button>
		</div>
	{/if}
	<ActionRow
		label="Clean up unused files"
		help="Removes cached images, covers and book folders that nothing in the library points to any more."
		button="Clean up"
		run={cleanup}
	/>
</SectionCard>

{#if confirming && file}<RestoreDialog
		{file}
		onClose={() => (confirming = false)}
		onDone={done}
	/>{/if}

<style>
	.file {
		position: relative;
		cursor: pointer;
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		width: 100%;
		cursor: pointer;
	}
	.file:focus-within {
		outline: 2px solid var(--action);
		outline-offset: 2px;
	}
	.danger {
		background: var(--elev2);
		color: var(--err);
	}
	.result {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		margin: -4px 0 8px;
		color: var(--ok);
		font-size: var(--fs-sm);
	}
</style>
