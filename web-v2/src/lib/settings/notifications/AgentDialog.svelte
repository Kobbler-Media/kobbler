<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import {
		createNotificationAgent,
		updateNotificationAgent,
		type NotificationAgent,
		type NotificationAgentType
	} from '#lib/api/notifications.js';
	import DialogForm from '#lib/ui/DialogForm.svelte';
	import {
		addableTypes,
		buildAgentInput,
		editDraft,
		hasStoredSecret,
		newDraft,
		plain,
		triggerLabel,
		userTriggers,
		type AgentDraft
	} from './agents.js';

	let {
		types,
		agent,
		onClose
	}: { types: NotificationAgentType[]; agent?: NotificationAgent; onClose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const initialType = agent ? types.find((t) => t.id === agent.agent_type) : undefined;
	let type = $state<NotificationAgentType | undefined>(initialType);
	// svelte-ignore state_referenced_locally
	let draft = $state<AgentDraft | undefined>(agent ? editDraft(initialType, agent) : undefined);
	let errors = $state<Record<string, string>>({});
	let apiError = $state('');
	let saving = $state(false);

	const title = $derived(
		agent
			? `Edit ${agent.name}`
			: type
				? `New ${type.display_name} service`
				: 'Add a notification service'
	);

	function pick(t: NotificationAgentType) {
		type = t;
		draft = newDraft(t);
		errors = {};
	}

	function toggleTrigger(t: string, on: boolean) {
		if (!draft) return;
		draft.triggers = on ? [...draft.triggers, t] : draft.triggers.filter((x) => x !== t);
	}

	async function save() {
		if (!type || !draft) return;
		const r = buildAgentInput(type, draft, agent);
		apiError = '';
		if (!r.ok) {
			errors = r.errors;
			return;
		}
		errors = {};
		saving = true;
		try {
			if (agent)
				await updateNotificationAgent(agent.id, {
					name: r.name,
					config: r.config,
					triggers: r.triggers
				});
			else
				await createNotificationAgent({
					agent_type: type.id,
					name: r.name,
					enabled: true,
					config: r.config,
					triggers: r.triggers
				});
			await invalidateAll();
			toasts.show(agent ? `${r.name} saved` : `${r.name} added`);
			onClose();
		} catch (e) {
			if (e instanceof ApiError && [400, 409, 422].includes(e.status)) apiError = e.message;
			else toasts.error(agent ? 'Could not save the service' : 'Could not add the service', e);
		} finally {
			saving = false;
		}
	}
</script>

<Modal {title} {onClose} width="560px">
	{#if !type || !draft}
		{#if agent}
			<p class="muted">
				This service's type is not known to this server any more, so it cannot be edited here.
			</p>
		{:else}
			<div class="types">
				{#each addableTypes(types) as t (t.id)}
					<button class="type" onclick={() => pick(t)}>
						<span class="name">{t.display_name}</span>
						<span class="muted small">{plain(t.description)}</span>
					</button>
				{/each}
			</div>
		{/if}
	{:else}
		<DialogForm id="agent-form" onsubmit={() => void save()}>
			<label class="field">
				<span class="label">Name</span>
				<input class="input" bind:value={draft.name} placeholder="My phone" autocomplete="off" />
				{#if errors.name}<span class="err">{errors.name}</span>{/if}
			</label>
			{#each type.config_fields as f (f.key)}
				{const stored = $derived(f.field_type === 'secret' && hasStoredSecret(agent, f.key))}
				<label class="field">
					<span class="label">{f.label}{f.required ? '' : ' (optional)'}</span>
					<input
						class="input"
						type={f.field_type === 'secret' ? 'password' : f.field_type === 'url' ? 'url' : 'text'}
						inputmode={f.field_type === 'number' ? 'numeric' : undefined}
						autocomplete="off"
						spellcheck="false"
						placeholder={stored ? 'Saved. Leave blank to keep it.' : (f.default ?? '')}
						bind:value={draft.config[f.key]}
					/>
					{#if f.description || f.help_url}
						<span class="muted small">
							{plain(f.description)}
							{#if f.help_url}<a href={f.help_url} target="_blank" rel="noreferrer">
									How to find this
								</a>{/if}
						</span>
					{/if}
					{#if errors[f.key]}<span class="err">{errors[f.key]}</span>{/if}
				</label>
			{/each}
			{#if userTriggers(type).length}
				<fieldset class="field">
					<legend class="label">Send a message when</legend>
					{#each userTriggers(type) as t (t)}
						<label class="check">
							<input
								type="checkbox"
								checked={draft.triggers.includes(t)}
								onchange={(e) => toggleTrigger(t, e.currentTarget.checked)}
							/>
							{triggerLabel(t)}
						</label>
					{/each}
				</fieldset>
			{/if}
			{#if apiError}<p class="err" role="alert">{apiError}</p>{/if}
		</DialogForm>
	{/if}
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose} disabled={saving}>Cancel</button>
		{#if type && draft}
			<button class="btn btn-primary" type="submit" form="agent-form" disabled={saving}>
				{saving ? 'Saving…' : agent ? 'Save' : 'Add'}
			</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.types {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.type {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		min-height: 56px;
		padding: 10px 14px;
		border-radius: var(--r2);
		background: var(--elev2);
		text-align: left;
	}
	.type:hover {
		background: var(--elev3);
	}
	.name {
		font-weight: 600;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.small a {
		margin-left: 4px;
	}
</style>
