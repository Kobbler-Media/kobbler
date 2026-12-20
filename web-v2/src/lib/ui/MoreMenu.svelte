<script lang="ts">
	import type { Snippet } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Menu } from '@koblibs/ui';

	/** The round "…" beside a hero's actions. Children are `menuitem`s; picking one closes it. */
	let { children }: { children: Snippet } = $props();
	let open = $state(false);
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
		{@render children()}
	</Menu>
</div>

<style>
	.more {
		position: relative;
	}
	@media (min-width: 701px) {
		.icon-btn {
			width: 48px;
			height: 48px;
		}
	}
</style>
