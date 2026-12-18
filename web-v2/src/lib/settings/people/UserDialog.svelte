<script lang="ts">
	import { Modal, toasts, Switch } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import type { UserSummary } from '#lib/api/types.js';
	import { createUser, updateUser } from '#lib/api/users.js';
	import {
		draftFromUser,
		emptyDraft,
		errorField,
		ROLES,
		userName,
		userPatch,
		validateDraft,
		type FieldErrors
	} from './people.js';

	let {
		user = null,
		isMe = false,
		onClose
	}: { user?: UserSummary | null; isMe?: boolean; onClose: () => void } = $props();

	const mode = $derived(user ? 'edit' : 'add');
	// svelte-ignore state_referenced_locally
	let d = $state(user ? draftFromUser(user) : emptyDraft());
	let errors = $state<FieldErrors>({});
	let busy = $state(false);

	const zones =
		typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

	async function save(e: SubmitEvent) {
		e.preventDefault();
		errors = validateDraft(d, mode);
		if (Object.keys(errors).length) return;
		busy = true;
		try {
			if (user) {
				const patch = userPatch(user, d);
				if (Object.keys(patch).length) await updateUser(user.id, patch);
				toasts.show(`${userName({ email: d.email, display_name: d.display_name })} saved`);
			} else {
				await createUser(
					d.email.trim(),
					d.password,
					d.role,
					d.display_name.trim() || undefined,
					d.is_kids
				);
				toasts.show(`${d.display_name.trim() || d.email.trim()} added`);
			}
			await invalidateAll();
			onClose();
		} catch (err) {
			if (err instanceof ApiError && [400, 409, 422].includes(err.status)) {
				const { field, message } = errorField(err.message);
				errors = { [field]: message };
			} else {
				toasts.error(user ? 'Could not save the changes' : 'Could not add the person', err);
			}
		} finally {
			busy = false;
		}
	}
</script>

<Modal title={user ? `Edit ${userName(user)}` : 'Add a person'} {onClose} width="480px">
	<form id="user-form" class="form" onsubmit={save} novalidate>
		<label class="field">
			<span>Email</span>
			<input
				class="input"
				type="email"
				autocomplete="off"
				bind:value={d.email}
				aria-invalid={!!errors.email}
			/>
			{#if errors.email}<em role="alert">{errors.email}</em>{/if}
		</label>
		<label class="field">
			<span>Name</span>
			<input
				class="input"
				bind:value={d.display_name}
				placeholder="Shown instead of the email"
				maxlength="80"
			/>
		</label>
		{#if !user}
			<label class="field">
				<span>Password</span>
				<input
					class="input"
					type="password"
					autocomplete="new-password"
					bind:value={d.password}
					aria-invalid={!!errors.password}
				/>
				{#if errors.password}<em role="alert">{errors.password}</em>{:else}<small>
						At least 8 characters. They can change it later.
					</small>{/if}
			</label>
		{/if}
		<label class="field">
			<span>Role</span>
			<select class="select" bind:value={d.role} disabled={isMe}>
				{#each ROLES as r (r.value)}<option value={r.value}>{r.label}: {r.help}</option>{/each}
			</select>
			{#if errors.role}<em role="alert">{errors.role}</em>{:else if isMe}<small>
					You cannot change your own role.
				</small>{/if}
		</label>
		<div class="switch-row">
			<span>
				<strong id="kids-label">Kids profile</strong>
				<small>
					Only titles rated PG-13 or TV-14 and under, or allowed by hand. No Live TV, IPTV or chat.
				</small>
			</span>
			<Switch
				checked={d.is_kids}
				label="Kids profile"
				disabled={isMe}
				onchange={(v) => (d.is_kids = v)}
			/>
		</div>
		{#if user}
			<label class="field">
				<span>Time zone</span>
				<select class="select" bind:value={d.timezone}>
					<option value="">Same as the server</option>
					{#if d.timezone && !zones.includes(d.timezone)}<option value={d.timezone}>
							{d.timezone}
						</option>{/if}
					{#each zones as z (z)}<option value={z}>{z.replaceAll('_', ' ')}</option>{/each}
				</select>
				{#if errors.timezone}<em role="alert">{errors.timezone}</em>{:else}<small>
						Used for quiet hours in notifications.
					</small>{/if}
			</label>
		{/if}
		{#if errors.form}<p class="err" role="alert">{errors.form}</p>{/if}
	</form>
	{#snippet footer()}
		<button class="btn btn-quiet" type="button" onclick={onClose} disabled={busy}>Cancel</button>
		<button class="btn btn-primary" type="submit" form="user-form" disabled={busy}>
			{busy ? 'Saving…' : user ? 'Save' : 'Add person'}
		</button>
	{/snippet}
</Modal>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.field > span,
	.switch-row strong {
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	small {
		color: var(--text-lo);
		font-size: var(--fs-xs);
	}
	em,
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		font-style: normal;
	}
	.switch-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.switch-row > span {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
</style>
