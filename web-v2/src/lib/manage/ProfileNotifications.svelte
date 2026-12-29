<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type {
		ChatNotificationPrefs,
		ChatNotificationPrefsUpdate,
		MuteDuration,
		NotificationTrigger
	} from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import type { Settled } from './settle.js';

	let { initial }: { initial: Settled<ChatNotificationPrefs> } = $props();

	let prefs = $state<ChatNotificationPrefs | null>(null);
	let busy = $state(false);
	let msg = $state<{ ok: boolean; text: string } | null>(null);
	let mute = $state<MuteDuration>('a_couple_of_hours');
	let from = $state('22:00');
	let to = $state('07:00');
	let zone = $state('');
	let browserZone = $state('');

	$effect(() => {
		if (initial.ok) adopt(initial.value);
		zone = auth.me?.timezone ?? '';
		browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	});

	const zones: string[] =
		typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

	const TRIGGERS: { id: NotificationTrigger; label: string }[] = [
		{ id: 'on_grab', label: 'A download starting' },
		{ id: 'on_import', label: 'Something arriving in the library or ready to stream' },
		{ id: 'on_failed', label: 'A search giving up' },
		{ id: 'on_media_corrupt', label: 'A file turning out to be broken' }
	];
	const MUTES: { id: MuteDuration; label: string }[] = [
		{ id: 'an_hour', label: 'An hour' },
		{ id: 'a_couple_of_hours', label: 'A couple of hours' },
		{ id: 'the_rest_of_today', label: 'The rest of today' },
		{ id: 'until_tomorrow', label: 'Until tomorrow morning' },
		{ id: 'a_week', label: 'A week' }
	];

	function adopt(p: ChatNotificationPrefs) {
		prefs = p;
		if (p.quiet_from && p.quiet_to) {
			from = p.quiet_from;
			to = p.quiet_to;
		}
	}

	async function change(u: ChatNotificationPrefsUpdate) {
		busy = true;
		msg = null;
		try {
			const next = await api.updateMyNotificationPrefs(u);
			adopt(next);
			msg = { ok: true, text: next.summary };
		} catch (e) {
			msg = { ok: false, text: errorText(e, 'Could not save.') };
		} finally {
			busy = false;
		}
	}

	function saveQuiet() {
		if (from === to)
			return void (msg = {
				ok: false,
				text: 'Start and end have to differ. Switch quiet hours off to be reachable all day.'
			});
		void change({ action: 'set_quiet_hours', quiet_from: from, quiet_to: to });
	}

	async function saveZone(value: string) {
		busy = true;
		msg = null;
		try {
			await api.updateMyTimezone(value);
			await auth.refresh();
			zone = value;
			msg = {
				ok: true,
				text: value ? `Quiet hours now follow ${value}.` : 'Back on the server clock.'
			};
			if (prefs) adopt(await api.getMyNotificationPrefs());
		} catch (e) {
			msg = { ok: false, text: errorText(e, 'Could not save the time zone.') };
		} finally {
			busy = false;
		}
	}

	const quietOn = $derived(prefs?.quiet_from != null);
	const when = (iso: string) =>
		new Date(iso).toLocaleString('en-GB', {
			weekday: 'short',
			hour: '2-digit',
			minute: '2-digit',
			...(prefs?.timezone ? { timeZone: prefs.timezone } : {})
		});
</script>

<div class="rows">
	<div class="row">
		<div>
			<strong>Time zone</strong>
			<p class="hint">Quiet hours and "until tomorrow" use this clock. Unset means the server's.</p>
		</div>
		<div class="ctl">
			<select
				class="select"
				value={zone}
				disabled={busy}
				onchange={(e) => saveZone(e.currentTarget.value)}
				aria-label="Time zone"
			>
				<option value="">Server default</option>
				{#each zones as z (z)}<option value={z}>{z}</option>{/each}
			</select>
			{#if browserZone && browserZone !== zone}<button
					class="btn btn-quiet btn-sm"
					disabled={busy}
					onclick={() => saveZone(browserZone)}
				>
					Use {browserZone}
				</button>{/if}
		</div>
	</div>

	{#if !initial.ok}
		<p class="err">Couldn't load your notification settings: {initial.error}</p>
	{:else if prefs}
		<div class="row">
			<div>
				<strong>Messages from the bot</strong>
				<p class="hint">{prefs.summary}</p>
			</div>
			<div class="ctl">
				<button
					class="btn btn-sm {prefs.enabled ? 'btn-primary' : 'btn-quiet'}"
					aria-pressed={prefs.enabled}
					disabled={busy}
					onclick={() => change({ action: 'resume' })}
				>
					On
				</button>
				<button
					class="btn btn-sm {!prefs.enabled ? 'btn-primary' : 'btn-quiet'}"
					aria-pressed={!prefs.enabled}
					disabled={busy}
					onclick={() => change({ action: 'mute', duration: 'indefinitely' })}
				>
					Off
				</button>
			</div>
		</div>
		<div class="row">
			<div><strong>Tell me about</strong></div>
			<div class="checks">
				{#each TRIGGERS as t (t.id)}
					<label>
						<input
							type="checkbox"
							checked={prefs.triggers.includes(t.id)}
							disabled={busy}
							onchange={(e) =>
								change({
									action: e.currentTarget.checked ? 'enable_trigger' : 'disable_trigger',
									trigger: t.id
								})}
						/>
						{t.label}
					</label>
				{/each}
			</div>
		</div>
		<div class="row">
			<div>
				<strong>Quiet hours</strong>
				<p class="hint">
					{quietOn
						? from > to
							? 'Runs past midnight.'
							: 'Same day.'
						: 'Off. Messages can arrive any time.'}
				</p>
			</div>
			<div class="ctl">
				<label class="inline">
					<input
						type="checkbox"
						checked={quietOn}
						disabled={busy}
						onchange={(e) =>
							e.currentTarget.checked ? saveQuiet() : change({ action: 'clear_quiet_hours' })}
					/> On
				</label>
				<input
					class="input time"
					type="time"
					bind:value={from}
					disabled={busy || !quietOn}
					aria-label="Quiet from"
				/>
				<input
					class="input time"
					type="time"
					bind:value={to}
					disabled={busy || !quietOn}
					aria-label="Quiet until"
				/>
				<button
					class="btn btn-quiet btn-sm"
					disabled={busy || !quietOn || (from === prefs.quiet_from && to === prefs.quiet_to)}
					onclick={saveQuiet}
				>
					Save
				</button>
			</div>
		</div>
		<div class="row">
			<div>
				<strong>Mute</strong>
				<p class="hint">
					{prefs.muted && prefs.muted_until
						? `Muted until ${when(prefs.muted_until)}.`
						: 'Silence it for a while without changing anything else.'}
				</p>
			</div>
			<div class="ctl">
				{#if prefs.muted}
					<button
						class="btn btn-quiet btn-sm"
						disabled={busy}
						onclick={() => change({ action: 'resume' })}
					>
						Resume now
					</button>
				{:else}
					<select class="select" bind:value={mute} disabled={busy} aria-label="Mute for">
						{#each MUTES as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
					</select>
					<button
						class="btn btn-quiet btn-sm"
						disabled={busy}
						onclick={() => change({ action: 'mute', duration: mute })}
					>
						Mute
					</button>
				{/if}
			</div>
		</div>
	{/if}
	{#if msg}<p class={{ err: !msg.ok, ok: msg.ok }} role={msg.ok ? 'status' : 'alert'}>
			{msg.text}
		</p>{/if}
</div>

<style>
	.rows {
		display: flex;
		flex-direction: column;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px 24px;
		min-height: 56px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line-soft);
		flex-wrap: wrap;
	}
	.row > div:first-child {
		flex: 1 1 240px;
	}
	.hint {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.ctl {
		display: flex;
		gap: 8px;
		align-items: center;
		flex-wrap: wrap;
	}
	.ctl .select {
		width: auto;
		max-width: 260px;
	}
	.time {
		width: 120px;
	}
	.checks {
		display: flex;
		flex-direction: column;
	}
	label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 40px;
	}
	input[type='checkbox'] {
		width: 18px;
		height: 18px;
		accent-color: var(--action);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		margin-top: 10px;
	}
	.ok {
		color: var(--ok);
		font-size: var(--fs-sm);
		margin-top: 10px;
	}
</style>
