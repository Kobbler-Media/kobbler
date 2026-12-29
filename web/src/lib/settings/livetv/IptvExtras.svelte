<script lang="ts">
	import { invalidate } from '$app/navigation';
	import type { FieldDef } from '@koblibs/ui';
	import { updateIptvSettings } from '#lib/api/iptv.js';
	import { TOPIC_DATA } from '../config.svelte.js';
	import SettingField from '../SettingField.svelte';

	let { settings }: { settings: Record<string, unknown> } = $props();

	// Stored with the IPTV data rather than in the server config, so they are not in the catalogue.
	const HISTORY: FieldDef = {
		key: 'epg_retention_days',
		label: 'Guide history kept',
		help: 'Past programmes stay this long on favourite channels, for catch-up.',
		kind: 'number',
		min: 1,
		max: 14,
		step: 1,
		unit: 'days'
	};
	const FOLDER: FieldDef = {
		key: 'recording_path',
		label: 'IPTV recordings folder',
		help: "Empty keeps recordings in the server's data folder.",
		kind: 'text',
		placeholder: '/media/recordings'
	};

	async function save(patch: Record<string, unknown>) {
		await updateIptvSettings(patch);
		await invalidate(TOPIC_DATA);
	}
</script>

<SettingField field={HISTORY} raw={settings.epg_retention_days ?? 7} {save} />
<SettingField field={FOLDER} raw={settings.recording_path} {save} />
