<script lang="ts">
	import type { Snippet } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Menu } from '@koblibs/ui';

	let {
		label,
		children,
		disabled = false
	}: { label: string; children: Snippet; disabled?: boolean } = $props();
	let open = $state(false);
</script>

<div class="more">
	<button
		class="icon-btn"
		aria-label={label}
		aria-haspopup="menu"
		aria-expanded={open}
		{disabled}
		onclick={() => (open = !open)}
	>
		<Ellipsis size={20} />
	</button>
	<Menu {open} onClose={() => (open = false)} {label}>{@render children()}</Menu>
</div>

<style>
	.more {
		position: relative;
	}
</style>
