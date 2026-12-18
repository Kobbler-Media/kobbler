<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Menu, toasts, SettingRow, Switch, advanced } from '@koblibs/ui';
	import ProviderDialog from './ProviderDialog.svelte';
	import {
		byPriority,
		capabilityLabel,
		moveUpdates,
		providerSummary,
		type ProviderLike,
		type ProviderUpdate
	} from './providers.js';

	let {
		heading,
		providers,
		update,
		empty
	}: {
		heading?: string;
		providers: ProviderLike[];
		update: (id: string, u: ProviderUpdate) => Promise<void>;
		empty: string;
	} = $props();

	const sorted = $derived(byPriority(providers));
	let menuFor = $state<string | null>(null);
	let editing = $state<ProviderLike | null>(null);
	let busy = $state<string | null>(null);

	async function toggle(p: ProviderLike, on: boolean) {
		busy = p.id;
		try {
			await update(p.id, { enabled: on });
			await invalidateAll();
			toasts.show(`${p.display_name} ${on ? 'turned on' : 'turned off'}`);
		} catch (e) {
			toasts.error(`Could not ${on ? 'turn on' : 'turn off'} ${p.display_name}`, e);
		} finally {
			busy = null;
		}
	}

	async function move(i: number, dir: -1 | 1) {
		const p = sorted[i];
		busy = p.id;
		try {
			for (const u of moveUpdates(sorted, i, dir)) await update(u.id, { priority: u.priority });
			await invalidateAll();
			toasts.show(`Moved ${p.display_name} ${dir < 0 ? 'up' : 'down'}`);
		} catch (e) {
			await invalidateAll();
			toasts.error(`Could not move ${p.display_name}`, e);
		} finally {
			busy = null;
		}
	}

	async function saveEdit(p: ProviderLike, u: ProviderUpdate) {
		await update(p.id, u);
		await invalidateAll();
		toasts.show(`${p.display_name} saved`);
	}
</script>

{#if heading}<h3 class="sub">{heading}</h3>{/if}
{#if !sorted.length}
	<p class="muted none">{empty}</p>
{/if}
{#each sorted as p, i (p.id)}
	<SettingRow label={i + 1 + '. ' + p.display_name} help={providerSummary(p)}>
		<Switch
			checked={p.enabled}
			label="Use {p.display_name}"
			disabled={busy === p.id}
			onchange={(v) => toggle(p, v)}
		/>
		<span class="more">
			<button
				class="icon-btn"
				aria-label="More for {p.display_name}"
				aria-haspopup="menu"
				aria-expanded={menuFor === p.id}
				onclick={() => (menuFor = menuFor === p.id ? null : p.id)}
			>
				<Ellipsis size={20} />
			</button>
			<Menu
				open={menuFor === p.id}
				onClose={() => (menuFor = null)}
				label="{p.display_name} actions"
				width="220px"
			>
				<button role="menuitem" onclick={() => (editing = p)}>Settings…</button>
				<button role="menuitem" disabled={i === 0 || busy !== null} onclick={() => move(i, -1)}>
					Ask earlier
				</button>
				<button
					role="menuitem"
					disabled={i === sorted.length - 1 || busy !== null}
					onclick={() => move(i, 1)}
				>
					Ask later
				</button>
			</Menu>
		</span>
	</SettingRow>
	{#if advanced.on}
		<p class="adv">
			<code>{p.provider_type}</code> · priority {p.priority} · {p.capabilities
				.map(capabilityLabel)
				.join(', ')}
		</p>
	{/if}
{/each}

{#if editing}
	{@const p = editing}
	<ProviderDialog provider={p} save={(u) => saveEdit(p, u)} onclose={() => (editing = null)} />
{/if}

<style>
	.sub {
		margin: 16px 0 4px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.sub:first-child {
		margin-top: 8px;
	}
	.none {
		padding: 12px 0;
	}
	.more {
		position: relative;
	}
	.adv {
		margin: -8px 0 8px;
		font-size: var(--fs-xs);
		color: var(--text-xlo);
	}
	.more :global([role='menuitem']:disabled) {
		opacity: 0.45;
	}
</style>
