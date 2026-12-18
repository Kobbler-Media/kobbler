<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Mic from '@lucide/svelte/icons/mic';
	import {
		getActivePreset,
		listVoicePresets,
		setActivePreset,
		type UserVoicePreset
	} from '#lib/api/voices.js';
	import { toasts, Menu } from '@koblibs/ui';

	let { onChanged }: { onChanged: () => void } = $props();

	let open = $state(false);
	let presets = $state<UserVoicePreset[] | null>(null);
	let active = $state<string | null>(null);

	async function toggle() {
		open = !open;
		if (!open || presets) return;
		try {
			const [list, current] = await Promise.all([listVoicePresets(), getActivePreset()]);
			presets = list;
			active = current?.id ?? null;
		} catch (e) {
			open = false;
			toasts.error('Could not load your voices', e);
		}
	}

	async function pick(id: string | null) {
		if (id === active) return;
		try {
			await setActivePreset(id);
			active = id;
			onChanged();
		} catch (e) {
			toasts.error('Could not change the voice', e);
		}
	}
</script>

<div class="anchor">
	<button class="tb" aria-label="Voice" aria-haspopup="menu" aria-expanded={open} onclick={toggle}>
		<Mic size={20} />
	</button>
	<Menu {open} onClose={() => (open = false)} label="Voice" placement="above" width="250px">
		{#if presets}
			<button role="menuitem" onclick={() => pick(null)}>
				<span class="name">Default voice</span>
				{#if active === null}<Check size={16} />{/if}
			</button>
			{#each presets as p (p.id)}
				<button role="menuitem" onclick={() => pick(p.id)}>
					<span class="name">{p.name}</span>
					{#if active === p.id}<Check size={16} />{/if}
				</button>
			{/each}
		{:else}
			<p class="menu-label">Loading voices…</p>
		{/if}
	</Menu>
</div>

<style>
	.anchor {
		position: relative;
	}
	.tb {
		display: grid;
		place-items: center;
		width: var(--hit);
		height: var(--hit);
		border-radius: var(--pill);
		color: var(--text-md);
	}
	.tb:hover,
	.tb[aria-expanded='true'] {
		background: var(--elev2);
		color: var(--text-hi);
	}
	button[role='menuitem'] {
		justify-content: space-between;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
