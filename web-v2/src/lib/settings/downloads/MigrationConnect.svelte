<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { testMigrationConnection } from '#lib/api/settings.js';
	import type { MigrationService } from '#lib/api/types.js';
	import { ActionRow, SettingRow } from '@koblibs/ui';
	import SecretInput from './SecretInput.svelte';
	import { SERVICES } from './migration.js';

	let {
		service,
		savedUrl,
		savedKey,
		onready
	}: {
		service: MigrationService;
		savedUrl: string;
		savedKey: string;
		onready: (ready: boolean) => void;
	} = $props();

	const svc = $derived(SERVICES[service]);
	// Seeded once from the saved config; afterwards the inputs and the last
	// successful test are the truth.
	// svelte-ignore state_referenced_locally
	let saved = $state({ url: savedUrl, key: savedKey });
	// svelte-ignore state_referenced_locally
	let url = $state(savedUrl);
	// svelte-ignore state_referenced_locally
	let key = $state(savedKey);

	// The preview reads the saved connection, so it is usable until the fields drift from it.
	$effect(() =>
		onready(!!saved.url && !!saved.key && url.trim() === saved.url && key.trim() === saved.key)
	);

	async function test() {
		const r = await testMigrationConnection(service, url.trim(), key.trim());
		saved = { url: url.trim(), key: key.trim() };
		await invalidateAll();
		return r.version ? `Connected to ${svc.label} ${r.version}.` : `Connected to ${svc.label}.`;
	}
</script>

<div class="svc">
	<h3>{svc.label}</h3>
	<SettingRow
		label="{svc.label} address"
		help="For example {svc.placeholder}."
		field={svc.urlKey}
		showKey={false}
		forId="mig-{service}-url"
	>
		<input
			id="mig-{service}-url"
			class="input"
			type="text"
			autocomplete="off"
			spellcheck="false"
			placeholder={svc.placeholder}
			bind:value={url}
		/>
	</SettingRow>
	<SettingRow
		label="{svc.label} API key"
		help="In {svc.label} under Settings, General."
		field={svc.apiKey}
		showKey={false}
		forId="mig-{service}-key"
	>
		<SecretInput id="mig-{service}-key" bind:value={key} />
	</SettingRow>
	<ActionRow
		label="Connect"
		help="Tests the connection and saves it."
		button="Test and save"
		disabled={!url.trim() || !key.trim()}
		run={test}
	/>
</div>

<style>
	.svc + :global(.svc) {
		margin-top: 12px;
	}
	h3 {
		font-size: var(--fs-md);
		margin: 16px 0 4px;
	}
	.input {
		width: min(340px, 100%);
	}
	@media (max-width: 600px) {
		.input {
			width: 100%;
		}
	}
</style>
