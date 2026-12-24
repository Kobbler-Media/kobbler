<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Bottom right, where every prompt appears while the controls are away. */
	let { children }: { children: Snippet } = $props();
</script>

<div class="corner">{@render children()}</div>

<style>
	.corner {
		position: absolute;
		right: var(--right);
		bottom: max(36px, env(safe-area-inset-bottom));
		z-index: 3;
		max-width: calc(100% - 2 * var(--side));
	}
	:global(.phone) .corner {
		bottom: 22px;
	}
	:global(.upright) .corner {
		bottom: 150px;
	}
</style>
