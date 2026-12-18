<script lang="ts">
	import { untrack } from 'svelte';
	import { Modal, Switch, advanced, errorText } from '@koblibs/ui';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import {
		configPatch,
		toDrafts,
		type FieldDraft,
		type ProviderLike,
		type ProviderUpdate
	} from './providers.js';

	let {
		provider,
		save,
		onclose
	}: { provider: ProviderLike; save: (u: ProviderUpdate) => Promise<void>; onclose: () => void } =
		$props();

	// The dialog edits a snapshot; the list behind it reloads after a save.
	const p = untrack(() => $state.snapshot(provider)) as ProviderLike;
	let enabled = $state(p.enabled);
	let priority = $state(String(p.priority));
	let drafts = $state<Record<string, FieldDraft>>(toDrafts(p.config_fields));
	let clear = $state<Set<string>>(new Set());
	let errors = $state<Record<string, string>>({});
	let error = $state('');
	let saving = $state(false);

	const savedSecret = (key: string) => {
		const v = p.config_fields.find((f) => f.key === key)?.current_value;
		return v !== null && v !== undefined && v !== '' && !clear.has(key);
	};

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const { config, errors: local } = configPatch(p.config_fields, drafts, clear);
		errors = local;
		error = '';
		const prio = Number(priority);
		if (!Number.isInteger(prio) || prio < 1)
			errors = { ...errors, priority: 'Enter a whole number from 1.' };
		if (Object.keys(errors).length) return;
		const update: ProviderUpdate = {};
		if (enabled !== p.enabled) update.enabled = enabled;
		if (prio !== p.priority) update.priority = prio;
		if (config) update.config = config;
		if (!Object.keys(update).length) return onclose();
		saving = true;
		try {
			await save(update);
			onclose();
		} catch (err) {
			error = errorText(err, 'Could not save.');
		} finally {
			saving = false;
		}
	}
</script>

<Modal title={p.display_name} onClose={onclose} width="560px" sheet>
	<form id="provider-form" class="form" onsubmit={submit}>
		<p class="muted">{p.description}</p>
		<a class="site" href={p.website} target="_blank" rel="noreferrer">
			{p.website.replace(/^https?:\/\//, '')}
			<ExternalLink size={14} />
		</a>
		<div class="row">
			<span class="label">Use this provider</span>
			<Switch checked={enabled} label="Use this provider" onchange={(v) => (enabled = v)} />
		</div>
		{#if advanced.on}
			<label class="field">
				<span class="label">Priority</span>
				<span class="help">Lower numbers are asked first.</span>
				<input class="input num" type="number" min="1" step="1" bind:value={priority} />
				{#if errors.priority}<span class="err" role="alert">{errors.priority}</span>{/if}
			</label>
		{/if}
		{#each p.config_fields as f (f.key)}
			{#if f.field_type === 'boolean'}
				<div class="row">
					<span class="label">{f.label}</span>
					<Switch
						checked={drafts[f.key] === true}
						label={f.label}
						onchange={(v) => (drafts[f.key] = v)}
					/>
				</div>
			{:else}
				<label class="field">
					<span class="label">{f.label}{f.required ? '' : ' (optional)'}</span>
					{#if f.description}<span class="help">{f.description}</span>{/if}
					<input
						class="input"
						type={f.field_type === 'secret'
							? 'password'
							: f.field_type === 'integer'
								? 'number'
								: 'text'}
						inputmode={f.field_type === 'integer' ? 'numeric' : undefined}
						autocomplete={f.field_type === 'secret' ? 'new-password' : 'off'}
						spellcheck="false"
						placeholder={f.field_type === 'secret'
							? savedSecret(f.key)
								? 'Saved. Type to replace it.'
								: 'Not set'
							: (f.default ?? '')}
						value={String(drafts[f.key] ?? '')}
						oninput={(e) => (drafts[f.key] = e.currentTarget.value)}
					/>
					{#if errors[f.key]}<span class="err" role="alert">{errors[f.key]}</span>{/if}
					<span class="links">
						{#if f.help_url}<a href={f.help_url} target="_blank" rel="noreferrer">
								Where to find this <ExternalLink size={14} />
							</a>{/if}
						{#if f.field_type === 'secret' && savedSecret(f.key)}
							<button
								type="button"
								class="linkish"
								onclick={() => (clear = new Set([...clear, f.key]))}
							>
								Remove saved {f.label}
							</button>
						{:else if f.field_type === 'secret' && clear.has(f.key)}
							<span class="muted">Will be removed when you save.</span>
							<button
								type="button"
								class="linkish"
								onclick={() => (clear = new Set([...clear].filter((k) => k !== f.key)))}
							>
								Keep it
							</button>
						{/if}
					</span>
				</label>
			{/if}
		{/each}
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</form>
	{#snippet footer()}
		<button type="button" class="btn btn-quiet" onclick={onclose} disabled={saving}>Cancel</button>
		<button type="submit" form="provider-form" class="btn btn-primary" disabled={saving}>
			{saving ? 'Saving…' : 'Save'}
		</button>
	{/snippet}
</Modal>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 8px;
	}
	.site,
	.links a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--action);
		font-size: var(--fs-sm);
		width: fit-content;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 48px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.label {
		font-weight: 600;
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.num {
		width: 120px;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 16px;
		font-size: var(--fs-sm);
	}
	.links:empty {
		display: none;
	}
	.linkish {
		min-height: var(--hit);
		color: var(--action);
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
