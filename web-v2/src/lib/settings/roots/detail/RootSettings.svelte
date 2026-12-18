<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { untrack } from 'svelte';
	import { ApiError } from '#lib/api/client.js';
	import { updateMediaRoot } from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { toasts, advanced, SectionCard, SettingRow, Switch } from '@koblibs/ui';
	import FolderBrowser from '../FolderBrowser.svelte';
	import { diff, formFromRoot, isDirty, validate, type RootForm } from './edit.js';

	let { root }: { root: MediaRoot } = $props();

	let form = $state<RootForm>(untrack(() => formFromRoot(root)));
	let saving = $state(false);
	let browsing = $state(false);
	let serverError = $state('');
	let tried = $state(false);

	// A reload after any write replaces the root; start the form over from it.
	$effect(() => {
		form = formFromRoot(root);
		serverError = '';
		tried = false;
	});

	const dirty = $derived(isDirty(root, form));
	const errors = $derived(tried ? validate(form) : {});

	async function save() {
		tried = true;
		if (Object.keys(validate(form)).length) return;
		saving = true;
		serverError = '';
		try {
			await updateMediaRoot(root.id, diff(root, form));
			toasts.show('Folder settings saved');
			await invalidateAll();
		} catch (e) {
			if (e instanceof ApiError && [400, 409, 422].includes(e.status)) serverError = e.message;
			toasts.error('Could not save the folder settings', e);
		} finally {
			saving = false;
		}
	}
</script>

<SectionCard id="root-settings" title="Settings">
	<SettingRow
		label="Name"
		help="Shown in Settings and when picking where something goes."
		forId="root-name"
	>
		<input id="root-name" class="input" bind:value={form.name} autocomplete="off" />
	</SettingRow>
	<SettingRow label="Folder" help="Where the files live on the server." error={errors.path}>
		<code class="path" title={form.path}><bdi>{form.path}</bdi></code>
		<button type="button" class="btn btn-quiet btn-sm" onclick={() => (browsing = true)}>
			Change
		</button>
	</SettingRow>
	<SettingRow
		label="Add new files on their own"
		help="Off: new files wait under Ready to add until you add them."
	>
		<Switch
			checked={form.auto_add}
			label="Add new files on their own"
			onchange={(v) => (form.auto_add = v)}
		/>
	</SettingRow>
	{#if advanced.on}
		<SettingRow
			label="Heavy jobs at once"
			help="How many thumbnail, analysis and extract jobs read from this folder together. 1 for a slow network share, 2 to 4 for a fast one, more for local SSDs."
			field="max_concurrent_io"
			forId="root-io"
			error={errors.max_concurrent_io}
		>
			<input
				id="root-io"
				class="input num"
				inputmode="numeric"
				bind:value={form.max_concurrent_io}
			/>
		</SettingRow>
		<SettingRow
			label="Full rescan every (seconds)"
			help="A safety net for files changed outside kobbler; downloads and watched folders are picked up straight away. Empty uses the server default."
			field="scan_interval_seconds"
			forId="root-scan"
			error={errors.scan_interval_seconds}
		>
			<input
				id="root-scan"
				class="input num"
				inputmode="numeric"
				placeholder="Default"
				bind:value={form.scan_interval_seconds}
			/>
		</SettingRow>
	{/if}
	{#snippet footer()}
		{#if serverError}<p class="err" role="alert">{serverError}</p>{/if}
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			disabled={!dirty || saving}
			onclick={() => (form = formFromRoot(root))}
		>
			Reset
		</button>
		<button type="button" class="btn btn-primary btn-sm" disabled={!dirty || saving} onclick={save}>
			{saving ? 'Saving…' : 'Save'}
		</button>
	{/snippet}
</SectionCard>

{#if browsing}
	<FolderBrowser
		path={form.path}
		oncancel={() => (browsing = false)}
		onpick={(p) => {
			form.path = p;
			browsing = false;
		}}
	/>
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
	.num {
		width: 120px;
	}
	.err {
		margin-right: auto;
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
