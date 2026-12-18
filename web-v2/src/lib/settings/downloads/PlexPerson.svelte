<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { linkPlexUser, unlinkPlexUser, type PlexStatus } from '#lib/api/plex.js';
	import type { UserSummary } from '#lib/api/types.js';
	import { toasts, SettingRow } from '@koblibs/ui';
	import {
		linkLine,
		needsPin,
		personName,
		plexUserLabel,
		rowAction,
		suggestChoice
	} from './plex.js';

	let { user, status, now }: { user: UserSummary; status: PlexStatus; now: Date } = $props();

	const link = $derived(status.links.find((l) => l.user_id === user.id));
	let choice = $derived(suggestChoice(user, status));
	let pin = $state('');
	let busy = $state(false);
	let error = $state('');

	const picked = $derived(status.plex_users.find((p) => String(p.id) === choice));
	const action = $derived(rowAction(choice, link));
	const line = $derived(linkLine(link, now));
	const name = $derived(personName(user));

	async function run(fn: () => Promise<unknown>, done: string, failed: string) {
		busy = true;
		error = '';
		try {
			await fn();
			pin = '';
			await invalidateAll();
			toasts.show(done);
		} catch (e) {
			if (e instanceof ApiError && e.status < 500) error = e.message;
			else toasts.error(failed, e);
		} finally {
			busy = false;
		}
	}

	const doLink = () =>
		run(
			() => linkPlexUser(user.id, Number(choice), pin),
			`${name} linked`,
			`Could not link ${name}`
		);
	const doUnlink = () =>
		run(() => unlinkPlexUser(user.id), `${name} unlinked`, `Could not unlink ${name}`);
</script>

<SettingRow
	label={name}
	help={line.error ? '' : line.text}
	error={line.error ? line.text : error}
	forId="plex-{user.id}"
>
	{#if status.plex_users.length || link}
		<select
			id="plex-{user.id}"
			class="select"
			bind:value={choice}
			disabled={busy}
			aria-label="Plex account for {name}"
		>
			<option value="">Not linked</option>
			{#each status.plex_users as p (p.id)}
				<option value={String(p.id)}>{plexUserLabel(p)}</option>
			{/each}
			{#if link && !status.plex_users.some((p) => p.id === link.plex_user_id)}
				<option value={String(link.plex_user_id)}>{link.plex_title}</option>
			{/if}
		</select>
	{/if}
	{#if action === 'link' && needsPin(picked, link)}
		<input
			class="input pin"
			type="password"
			inputmode="numeric"
			autocomplete="off"
			placeholder="PIN"
			aria-label="Plex PIN for {picked?.title}"
			bind:value={pin}
			disabled={busy}
		/>
	{/if}
	{#if action === 'link'}
		<button class="btn btn-primary btn-sm" disabled={busy} onclick={doLink}>
			{busy ? 'Linking…' : 'Link'}
		</button>
	{:else if action === 'unlink'}
		<button class="btn btn-quiet btn-sm danger" disabled={busy} onclick={doUnlink}>
			{busy ? 'Unlinking…' : 'Unlink'}
		</button>
	{/if}
</SettingRow>
{#if line.error && error}<p class="err" role="alert">{error}</p>{/if}

<style>
	.select {
		width: 200px;
		min-width: 0;
	}
	.pin {
		width: 96px;
	}
	.danger {
		color: var(--err);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		margin: -4px 0 8px;
	}
	@media (max-width: 600px) {
		.select {
			flex: 1;
			width: auto;
		}
	}
</style>
