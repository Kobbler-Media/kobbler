<script lang="ts">
	import { onMount } from 'svelte';
	import * as api from '#lib/api/index.js';
	import type { KindleDelivery, KindleTarget } from '#lib/api/index.js';
	import { ManageCard, toasts } from '@koblibs/ui';

	let { bookId }: { bookId: string } = $props();

	let targets = $state<KindleTarget[] | null>(null);
	let deliveries = $state<KindleDelivery[]>([]);
	let sending = $state('');

	onMount(async () => {
		try {
			const [account, d] = await Promise.all([
				api.getKindleAccount(),
				api.getBookKindleDeliveries(bookId)
			]);
			targets = account.connected ? account.targets.filter((t) => t.enabled) : [];
			deliveries = d.deliveries;
		} catch (e) {
			targets = [];
			toasts.error('Could not load Kindle devices', e);
		}
	});

	async function send(t: KindleTarget, force: boolean) {
		sending = t.id;
		try {
			await api.sendToKindle(bookId, t.id, force);
			toasts.show(`Sending to ${t.device_name || t.device_serial}`);
			deliveries = (await api.getBookKindleDeliveries(bookId)).deliveries;
		} catch (e) {
			toasts.error('Could not send to Kindle', e);
		} finally {
			sending = '';
		}
	}
</script>

<!-- Only rendered with a connected Kindle account; nothing to show otherwise. -->
{#if targets && targets.length}
	<ManageCard title="Send to Kindle">
		<ul>
			{#each targets as t (t.id)}
				{const sent = $derived(deliveries.find((d) => d.target_id === t.id))}
				<li>
					<span>{t.device_name || t.device_serial}</span>
					{#if sent}
						<span class="muted small">
							Sent {new Date(sent.delivered_at).toLocaleDateString('en-GB', {
								day: 'numeric',
								month: 'short'
							})}
						</span>
						<button
							class="btn btn-quiet btn-sm"
							disabled={!!sending}
							title="Sending again makes a second copy on the Kindle"
							onclick={() => send(t, true)}
						>
							Send again
						</button>
					{:else}
						<button
							class="btn btn-quiet btn-sm"
							disabled={!!sending}
							onclick={() => send(t, false)}
						>
							{sending === t.id ? 'Sending…' : 'Send'}
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	</ManageCard>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	li > span:first-child {
		flex: 1;
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
