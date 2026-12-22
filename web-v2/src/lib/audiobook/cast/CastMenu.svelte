<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Menu, Confirm } from '@koblibs/ui';
	import type { AnalysisOption, StartOptions } from './castMenu.js';

	interface Props {
		options: AnalysisOption[];
		busy: boolean;
		onStart: (options: StartOptions) => Promise<void>;
	}

	let { options, busy, onStart }: Props = $props();

	let open = $state(false);
	let confirming = $state<AnalysisOption | null>(null);
	const safe = $derived(options.filter((o) => !o.danger));
	const danger = $derived(options.filter((o) => o.danger));
</script>

<div class="more">
	<button
		class="icon-btn ringed"
		aria-label="Analysis options"
		aria-haspopup="menu"
		aria-expanded={open}
		disabled={busy}
		onclick={() => (open = !open)}
	>
		<Ellipsis size={22} />
	</button>
	<Menu {open} onClose={() => (open = false)} label="Analysis options" width="300px">
		{#each safe as o (o.label)}
			<button role="menuitem" onclick={() => (confirming = o)}>{o.label}…</button>
		{/each}
		{#if safe.length && danger.length}<hr />{/if}
		{#each danger as o (o.label)}
			<button role="menuitem" class="danger" onclick={() => (confirming = o)}>{o.label}…</button>
		{/each}
	</Menu>
</div>

{#if confirming}
	{const o = $derived(confirming)}
	<Confirm
		title={o.title}
		message={o.message}
		confirmLabel={o.confirmLabel}
		danger={o.danger}
		onCancel={() => (confirming = null)}
		onConfirm={async () => {
			await onStart(o.options);
			confirming = null;
		}}
	/>
{/if}

<style>
	.more {
		position: relative;
	}
</style>
