<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { goto, invalidateAll } from '$app/navigation';
	import { revokeSession } from '#lib/api/auth.js';
	import type { SessionSummary } from '#lib/api/types.js';
	import { link } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toasts, Confirm, SectionCard } from '@koblibs/ui';
	import { groupSessions, sessionMeta, sessionTitle } from './people.js';

	let { sessions }: { sessions: SessionSummary[] } = $props();

	const SHOWN = 5;
	const groups = $derived(groupSessions(sessions, auth.me?.user_id));
	let expanded = $state<Record<string, boolean>>({});
	let revoking = $state<SessionSummary | null>(null);

	async function revoke(s: SessionSummary) {
		await revokeSession(s.id);
		revoking = null;
		if (s.is_current) {
			auth.markSignedOut();
			await goto(link('/login'));
			return;
		}
		await invalidateAll();
		toasts.show(`${sessionTitle(s)} signed out`);
	}
</script>

<SectionCard {...section('sessions')}>
	{#if groups.length === 0}
		<p class="empty-row">Nobody is signed in.</p>
	{/if}
	{#each groups as g (g.userId)}
		{@const all = expanded[g.userId]}
		<div class="group">
			<h3>{g.name} <span class="count">{g.sessions.length}</span></h3>
			{#each all ? g.sessions : g.sessions.slice(0, SHOWN) as s (s.id)}
				<div class="row">
					<div class="text">
						<span class="label">{sessionTitle(s)}</span>
						<span class="help">{sessionMeta(s)}</span>
					</div>
					<button class="btn btn-quiet btn-sm danger-text" onclick={() => (revoking = s)}>
						Sign out
					</button>
				</div>
			{/each}
			{#if g.sessions.length > SHOWN}
				<button
					class="btn btn-quiet btn-sm more"
					onclick={() => (expanded = { ...expanded, [g.userId]: !all })}
				>
					{all ? 'Show fewer' : `Show ${g.sessions.length - SHOWN} more`}
				</button>
			{/if}
		</div>
	{/each}
</SectionCard>

{#if revoking}
	{@const s = revoking}
	<Confirm
		title={s.is_current ? 'Sign out of this browser?' : `Sign out ${sessionTitle(s)}?`}
		message={s.is_current
			? 'You will need to sign in again here.'
			: `${s.display_name?.trim() || s.email} will need to sign in again on it.`}
		confirmLabel="Sign out"
		onCancel={() => (revoking = null)}
		onConfirm={() => revoke(s)}
	/>
{/if}

<style>
	.group {
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
	}
	.group:first-child {
		border-top: 0;
	}
	h3 {
		font-size: var(--fs-sm);
		color: var(--text-md);
		padding: 8px 0 4px;
		overflow-wrap: anywhere;
	}
	.count {
		color: var(--text-lo);
		font-weight: 500;
		margin-left: 4px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 8px 0;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.label {
		font-weight: 600;
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		margin-top: 2px;
	}
	.danger-text {
		color: var(--err);
	}
	.more {
		margin: 4px 0 8px;
	}
	.empty-row {
		color: var(--text-lo);
		padding: 12px 0;
	}
</style>
