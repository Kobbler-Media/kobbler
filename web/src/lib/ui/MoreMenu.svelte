<script lang="ts">
	import type { Snippet } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Menu } from '@koblibs/ui';
	import { rowOverflow } from './actionOverflow.svelte.js';

	/** The round "…" beside a hero's actions, starting with the ones the row has no room for.
	 *  Children are `menuitem`s; picking one closes it. */
	let { children }: { children?: Snippet } = $props();
	let open = $state(false);

	const overflow = rowOverflow();
	const copyOf = (icon: SVGElement | null) => (at: HTMLElement) =>
		at.replaceChildren(...(icon ? [icon.cloneNode(true)] : []));
	$effect(() => {
		if (!overflow || !children) return;
		overflow.hosted = true;
		return () => (overflow.hosted = false);
	});
</script>

<div class="more">
	<button
		class="icon-btn ringed"
		aria-label="More actions"
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={() => (open = !open)}
	>
		<Ellipsis size={22} />
	</button>
	<Menu {open} onClose={() => (open = false)} label="More actions" align="start">
		{#if overflow?.hidden.length}
			{#each overflow.hidden as action (action.label)}
				<button role="menuitem" onclick={action.run}>
					<span class="icon" {@attach copyOf(action.icon)}></span>
					{action.label}
				</button>
			{/each}
			{#if children}<hr />{/if}
		{/if}
		{@render children?.()}
	</Menu>
</div>

<style>
	.more {
		position: relative;
	}
	.icon {
		display: grid;
	}
	.icon-btn[aria-expanded='true'] {
		background: color-mix(in srgb, var(--text-hi) 18%, transparent);
		color: var(--text-hi);
	}
	@media (min-width: 701px) {
		.icon-btn {
			width: 48px;
			height: 48px;
		}
	}
</style>
