<script lang="ts">
	import { goto } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { SessionSummary } from '#lib/api/types.js';
	import Rows from './Rows.svelte';
	import Row from './Row.svelte';
	import { StatusPill, Confirm, toasts, errorText } from '@koblibs/ui';
	import { clientLabel } from './health.js';
	import { ago } from './time.js';
	import { joinMeta } from '#lib/media/format.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link } from '#lib/shell/link.js';
	import type { Settled } from './settle.js';

	let { initial }: { initial: Settled<SessionSummary[]> } = $props();

	let sessions = $state<SessionSummary[]>([]);
	let error = $state('');
	let everyone = $state(false);
	let revoking = $state<SessionSummary | null>(null);

	$effect(() => {
		if (initial.ok) sessions = initial.value;
		else error = initial.error;
	});

	async function load() {
		error = '';
		try {
			sessions = await api.getSessions(everyone && auth.isAdmin);
		} catch (e) {
			error = errorText(e, 'Could not load sessions.');
		}
	}

	const expiry = (iso: string) => {
		const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
		return days <= 0
			? 'expired'
			: days <= 7
				? `expires in ${days} day${days === 1 ? '' : 's'}`
				: null;
	};
</script>

<div class="top">
	<p class="muted">
		Every signed-in app, TV and browser. Signing one out takes effect straight away; the rest stay
		signed in.
	</p>
	{#if auth.isAdmin}
		<label class="check">
			<input type="checkbox" bind:checked={everyone} onchange={load} /> Everyone's
		</label>
	{/if}
</div>
{#if error}
	<p class="err">{error}</p>
{:else if sessions.length === 0}
	<p class="empty">No signed-in devices.</p>
{:else}
	<Rows label="Signed-in devices">
		{#each sessions as s (s.id)}
			<Row
				title={s.device_name?.trim() || clientLabel(s.client_kind)}
				noArt
				sub={joinMeta(
					s.device_name ? clientLabel(s.client_kind) : null,
					everyone ? s.display_name || s.email : null,
					s.last_used_at ? `used ${ago(s.last_used_at)}` : 'not used yet',
					`signed in ${ago(s.created_at)}`,
					s.created_by_email ? `set up by ${s.created_by_email}` : null,
					expiry(s.expires_at)
				)}
			>
				{#snippet pill()}{#if s.is_current}<StatusPill
							label="This browser"
							tone="ok"
						/>{/if}{/snippet}
				{#snippet actions()}<button class="btn btn-quiet btn-sm" onclick={() => (revoking = s)}>
						Sign out
					</button>{/snippet}
			</Row>
		{/each}
	</Rows>
{/if}

{#if revoking}
	{@const s = revoking}
	<Confirm
		title={s.is_current
			? 'Sign out of this browser?'
			: `Sign out ${s.device_name?.trim() || clientLabel(s.client_kind)}?`}
		message={s.is_current
			? "You'll need your password to come back."
			: 'That device has to sign in again to use kobbler.'}
		confirmLabel="Sign out"
		onCancel={() => (revoking = null)}
		onConfirm={async () => {
			await api.revokeSession(s.id);
			revoking = null;
			if (s.is_current) {
				auth.markSignedOut();
				await goto(link('/login'));
				return;
			}
			toasts.show('Signed out');
			await load();
		}}
	/>
{/if}

<style>
	.top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}
	.muted {
		font-size: var(--fs-sm);
		max-width: 620px;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		font-size: var(--fs-sm);
	}
	.check input {
		width: 18px;
		height: 18px;
		accent-color: var(--action);
	}
	.err {
		color: var(--err);
	}
</style>
