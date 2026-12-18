<script lang="ts">
	import * as api from '#lib/api/index.js';
	import { Confirm, toasts, errorText } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { passwordProblem, pinProblem } from './profile.js';

	let pw = $state({ current: '', next: '', confirm: '' });
	let pwBusy = $state(false);
	let pwMsg = $state<{ ok: boolean; text: string } | null>(null);

	let pin = $state({ next: '', confirm: '' });
	let pinBusy = $state(false);
	let pinMsg = $state<{ ok: boolean; text: string } | null>(null);
	let clearing = $state(false);

	async function changePassword(e: SubmitEvent) {
		e.preventDefault();
		const problem = passwordProblem(pw.current, pw.next, pw.confirm);
		if (problem) return void (pwMsg = { ok: false, text: problem });
		pwBusy = true;
		pwMsg = null;
		try {
			await api.changeMyPassword(pw.current, pw.next);
			pw = { current: '', next: '', confirm: '' };
			pwMsg = { ok: true, text: 'Password changed.' };
		} catch (err) {
			pwMsg = { ok: false, text: errorText(err, 'Could not change the password.') };
		} finally {
			pwBusy = false;
		}
	}

	async function setPin(e: SubmitEvent) {
		e.preventDefault();
		const problem = pinProblem(pin.next, pin.confirm);
		if (problem) return void (pinMsg = { ok: false, text: problem });
		pinBusy = true;
		pinMsg = null;
		const had = auth.me?.has_pin;
		try {
			await api.setMyProfilePin(pin.next.trim());
			pin = { next: '', confirm: '' };
			await auth.refresh();
			pinMsg = { ok: true, text: had ? 'PIN changed.' : 'PIN set.' };
		} catch (err) {
			pinMsg = { ok: false, text: errorText(err, 'Could not set the PIN.') };
		} finally {
			pinBusy = false;
		}
	}
</script>

<div class="two">
	<form onsubmit={changePassword}>
		<h3>Password</h3>
		<label>
			Current password <input
				class="input"
				type="password"
				autocomplete="current-password"
				bind:value={pw.current}
			/>
		</label>
		<label>
			New password <input
				class="input"
				type="password"
				autocomplete="new-password"
				bind:value={pw.next}
			/>
		</label>
		<label>
			Type it again <input
				class="input"
				type="password"
				autocomplete="new-password"
				bind:value={pw.confirm}
			/>
		</label>
		{#if pwMsg}<p class:err={!pwMsg.ok} class:ok={pwMsg.ok} role={pwMsg.ok ? 'status' : 'alert'}>
				{pwMsg.text}
			</p>{/if}
		<button class="btn btn-primary" disabled={pwBusy || !pw.current || !pw.next}>
			{pwBusy ? 'Changing…' : 'Change password'}
		</button>
	</form>

	<form onsubmit={setPin}>
		<h3>Profile PIN</h3>
		<p class="muted">
			{auth.me?.has_pin
				? 'Set. Anyone switching to your profile on a shared phone or TV is asked for it.'
				: 'Optional. Asked for when someone switches to your profile on a shared phone or TV.'}
		</p>
		<label>
			{auth.me?.has_pin ? 'New PIN' : 'PIN'}
			<input
				class="input"
				type="password"
				inputmode="numeric"
				autocomplete="off"
				maxlength="32"
				bind:value={pin.next}
			/>
		</label>
		<label>
			Type it again <input
				class="input"
				type="password"
				inputmode="numeric"
				autocomplete="off"
				maxlength="32"
				bind:value={pin.confirm}
			/>
		</label>
		{#if pinMsg}<p
				class:err={!pinMsg.ok}
				class:ok={pinMsg.ok}
				role={pinMsg.ok ? 'status' : 'alert'}
			>
				{pinMsg.text}
			</p>{/if}
		<div class="btns">
			<button class="btn btn-primary" disabled={pinBusy || !pin.next}>
				{auth.me?.has_pin ? 'Change PIN' : 'Set PIN'}
			</button>
			{#if auth.me?.has_pin}<button
					type="button"
					class="btn btn-quiet"
					disabled={pinBusy}
					onclick={() => (clearing = true)}
				>
					Remove PIN
				</button>{/if}
		</div>
	</form>
</div>

{#if clearing}
	<Confirm
		title="Remove your profile PIN?"
		message="Anyone on a shared device can switch to your profile without it."
		confirmLabel="Remove PIN"
		onCancel={() => (clearing = false)}
		onConfirm={async () => {
			await api.clearMyProfilePin();
			clearing = false;
			await auth.refresh();
			toasts.show('PIN removed');
		}}
	/>
{/if}

<style>
	.two {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
		gap: 28px;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
	}
	h3 {
		font-size: var(--fs-md);
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.muted {
		font-size: var(--fs-sm);
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
	.ok {
		color: var(--ok);
		font-size: var(--fs-sm);
	}
</style>
