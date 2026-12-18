<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { updateIptvSettings } from '#lib/api/iptv.js';
	import { toasts, advanced, SettingRow } from '@koblibs/ui';
	import { parseExtras, toExtrasDraft, type IptvExtrasDraft } from './iptvSettings.js';

	let { settings }: { settings: Record<string, unknown> } = $props();

	const saved = $derived(toExtrasDraft(settings));
	let edits = $state<Partial<IptvExtrasDraft>>({});
	let errors = $state<Partial<Record<keyof IptvExtrasDraft, string>>>({});
	let saving = $state(false);

	const draft = $derived({ ...saved, ...edits });
	const dirty = $derived(draft.days.trim() !== saved.days || draft.path.trim() !== saved.path);

	function set(k: keyof IptvExtrasDraft, v: string) {
		edits = { ...edits, [k]: v };
		errors = {};
	}

	async function save() {
		const r = parseExtras(draft, saved);
		if (!r.ok) {
			errors = { [r.field]: r.error };
			return;
		}
		saving = true;
		try {
			await updateIptvSettings(r.patch);
			await invalidateAll();
			edits = {};
			toasts.show('IPTV guide and recordings saved');
		} catch (e) {
			toasts.error('Could not save IPTV guide and recordings', e);
		} finally {
			saving = false;
		}
	}
</script>

<SettingRow
	label="Guide history kept"
	help="Past programmes stay this long on favourite channels, for catch-up."
	field="epg_retention_days"
	error={errors.days}
	forId="iptv-epg-days"
>
	<span class="num">
		<input
			id="iptv-epg-days"
			class="input"
			type="number"
			inputmode="numeric"
			min="1"
			max="14"
			step="1"
			value={draft.days}
			disabled={saving}
			oninput={(e) => set('days', e.currentTarget.value)}
		/>
		<span class="unit">days</span>
	</span>
</SettingRow>
{#if advanced.on}
	<SettingRow
		label="IPTV recordings folder"
		help="Empty keeps recordings in the server's data folder."
		field="recording_path"
		error={errors.path}
		forId="iptv-rec-path"
	>
		<input
			id="iptv-rec-path"
			class="input path"
			type="text"
			autocomplete="off"
			spellcheck="false"
			placeholder="/media/recordings"
			value={draft.path}
			disabled={saving}
			oninput={(e) => set('path', e.currentTarget.value)}
		/>
	</SettingRow>
{/if}
<div class="save">
	{#if dirty}
		<span class="muted small">Unsaved changes</span>
		<button
			class="btn btn-quiet btn-sm"
			disabled={saving}
			onclick={() => ((edits = {}), (errors = {}))}
		>
			Reset
		</button>
	{/if}
	<button class="btn btn-quiet btn-sm" disabled={!dirty || saving} onclick={save}>
		{saving ? 'Saving…' : 'Save guide and recordings'}
	</button>
</div>

<style>
	.num {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.num .input {
		width: 120px;
	}
	.unit,
	.small {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.path {
		width: min(340px, 100%);
	}
	.save {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		padding: 4px 0 8px;
	}
	@media (max-width: 600px) {
		.path {
			width: 100%;
		}
	}
</style>
