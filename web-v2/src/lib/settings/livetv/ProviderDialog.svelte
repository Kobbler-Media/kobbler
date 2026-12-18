<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { createIptvProvider, updateIptvProvider } from '#lib/api/iptv.js';
	import { toasts, EditorSheet, Switch } from '@koblibs/ui';
	import {
		FORMATS,
		parseProviderDraft,
		toProviderDraft,
		type Provider,
		type ProviderDraft
	} from './providers.js';

	let { provider, onClose }: { provider?: Provider; onClose: () => void } = $props();

	const editing = untrack(() => !!provider);
	let d = $state<ProviderDraft>(untrack(() => toProviderDraft(provider)));
	let errors = $state<Partial<Record<keyof ProviderDraft, string>>>({});

	async function submit() {
		const r = parseProviderDraft(d, editing);
		if (!r.ok) {
			errors = { [r.field]: r.error };
			return;
		}
		errors = {};
		if (provider) await updateIptvProvider(provider.id, r.input);
		else await createIptvProvider({ ...r.input, password: r.input.password ?? '' });
		await invalidateAll();
		toasts.show(
			editing ? `Saved ${r.input.name}` : `Added ${r.input.name}. Sync it to load its channels.`
		);
		onClose();
	}
</script>

<EditorSheet
	title={editing ? `Edit ${provider?.name}` : 'Add an IPTV source'}
	submitLabel={editing ? 'Save' : 'Add source'}
	onSubmit={submit}
	{onClose}
>
	<label class="wide">
		Name
		<input class="input" bind:value={d.name} placeholder="My IPTV service" autocomplete="off" />
		{#if errors.name}<span class="err" role="alert">{errors.name}</span>{/if}
	</label>
	<label class="wide">
		Server address
		<input
			class="input"
			type="url"
			inputmode="url"
			bind:value={d.url}
			placeholder="http://provider.example.com:8080"
			autocomplete="off"
			spellcheck="false"
		/>
		{#if errors.url}<span class="err" role="alert">{errors.url}</span>{/if}
	</label>
	<label>
		Username
		<input class="input" bind:value={d.username} autocomplete="off" spellcheck="false" />
		{#if errors.username}<span class="err" role="alert">{errors.username}</span>{/if}
	</label>
	<label>
		Password
		<input
			class="input"
			type="password"
			bind:value={d.password}
			autocomplete="new-password"
			placeholder={editing ? 'Unchanged' : ''}
		/>
		{#if errors.password}<span class="err" role="alert">{errors.password}</span>{/if}
	</label>
	<label>
		Stream format
		<select class="select" bind:value={d.format}>
			{#each FORMATS as f (f.value)}<option value={f.value}>{f.label}</option>{/each}
		</select>
	</label>
	<label>
		Sync every (hours)
		<input
			class="input"
			type="number"
			min="1"
			max="168"
			step="1"
			inputmode="numeric"
			bind:value={d.hours}
		/>
		{#if errors.hours}<span class="err" role="alert">{errors.hours}</span>{/if}
	</label>
	{#if editing}
		<div class="check">
			<Switch checked={d.enabled} label="Use this source" onchange={(v) => (d.enabled = v)} />
			<span>Use this source</span>
		</div>
	{/if}
</EditorSheet>

<style>
	.err {
		color: var(--err);
	}
	.check {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 12px;
	}
</style>
