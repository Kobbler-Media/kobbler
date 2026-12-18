<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import { pairingProblem } from './profile.js';

	let code = $state('');
	let server = $state(typeof window === 'undefined' ? '' : window.location.origin);
	let busy = $state(false);
	let msg = $state<{ ok: boolean; text: string } | null>(null);

	async function link(e: SubmitEvent) {
		e.preventDefault();
		const problem = pairingProblem(code);
		if (problem) return void (msg = { ok: false, text: problem });
		busy = true;
		msg = null;
		try {
			await api.linkAppWithPin(code.trim().toUpperCase(), server.trim());
			code = '';
			msg = { ok: true, text: 'The app is signed in to your account.' };
		} catch (err) {
			msg = { ok: false, text: errorText(err, 'Could not link the app.') };
		} finally {
			busy = false;
		}
	}
</script>

<form onsubmit={link}>
	<p class="muted">
		Open kobbler on a phone or TV and choose sign in with a code. Type the code it shows here.
	</p>
	<div class="fields">
		<label>
			Code <input
				class="input code"
				bind:value={code}
				maxlength="32"
				autocomplete="off"
				autocapitalize="characters"
				placeholder="K7M2P9XR"
			/>
		</label>
		<label>
			Server address the app should use <input class="input" bind:value={server} inputmode="url" />
		</label>
	</div>
	{#if msg}<p class:err={!msg.ok} class:ok={msg.ok} role={msg.ok ? 'status' : 'alert'}>
			{msg.text}
		</p>{/if}
	<button class="btn btn-primary" disabled={busy || code.trim().length < 4 || !server.trim()}>
		{busy ? 'Linking…' : 'Link app'}
	</button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 12px;
		align-items: flex-start;
	}
	.fields {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
		gap: 12px;
		width: 100%;
	}
	@media (max-width: 599px) {
		.fields {
			grid-template-columns: 1fr;
		}
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.code {
		text-transform: uppercase;
		letter-spacing: 0.12em;
		font-family: ui-monospace, monospace;
	}
	.muted {
		font-size: var(--fs-sm);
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
