<script lang="ts">
	import { onMount } from 'svelte';
	import { getVapidKey, subscribeWebPush, unsubscribeWebPush } from '#lib/api/notifications.js';
	import { Switch, errorText } from '@koblibs/ui';
	import { keyB64Url, vapidKey } from './push.js';

	let mode = $state<'checking' | 'unsupported' | 'blocked' | 'off' | 'on'>('checking');
	let busy = $state(false);
	let error = $state('');

	// serviceWorker.ready never settles when registration failed (plain http on a LAN does that), so give up after a while.
	async function registration(): Promise<ServiceWorkerRegistration> {
		return Promise.race([
			navigator.serviceWorker.ready,
			new Promise<never>((_, reject) =>
				setTimeout(
					() =>
						reject(
							new Error('This browser only allows notifications from a secure (https) address.')
						),
					5000
				)
			)
		]);
	}

	onMount(async () => {
		if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.isSecureContext)
			return void (mode = 'unsupported');
		if (Notification.permission === 'denied') return void (mode = 'blocked');
		try {
			mode = (await (await registration()).pushManager.getSubscription()) ? 'on' : 'off';
		} catch {
			mode = 'unsupported';
		}
	});

	async function turnOn() {
		const reg = await registration();
		const sub = await reg.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: vapidKey(await getVapidKey())
		});
		await subscribeWebPush({
			endpoint: sub.endpoint,
			p256dh: keyB64Url(sub.getKey('p256dh')),
			auth: keyB64Url(sub.getKey('auth')),
			user_agent: navigator.userAgent
		});
	}

	async function turnOff() {
		const sub = await (await registration()).pushManager.getSubscription();
		if (!sub) return;
		await unsubscribeWebPush(sub.endpoint);
		await sub.unsubscribe();
	}

	async function change(on: boolean) {
		busy = true;
		error = '';
		try {
			await (on ? turnOn() : turnOff());
			mode = on ? 'on' : 'off';
		} catch (e) {
			if (Notification.permission === 'denied') mode = 'blocked';
			else error = errorText(e, 'That did not work.');
		} finally {
			busy = false;
		}
	}

	const hint = $derived(
		{
			checking: 'Checking this browser…',
			unsupported:
				"This browser can't show notifications from kobbler. Use https, or another browser.",
			blocked:
				'Notifications are blocked for this site. Allow them in your browser settings, then come back.',
			off: 'Pop-up alerts on this device when something you asked for arrives or fails.',
			on: 'On for this browser. Other devices have their own switch.'
		}[mode]
	);
</script>

<div class="row">
	<div>
		<strong>Notifications on this device</strong>
		<p class="hint">{hint}</p>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</div>
	{#if mode === 'on' || mode === 'off'}
		<Switch
			label="Notifications on this device"
			checked={mode === 'on'}
			disabled={busy}
			onchange={change}
		/>
	{/if}
</div>

<style>
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px 24px;
		min-height: 56px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line-soft);
	}
	.hint {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		margin-top: 6px;
	}
</style>
