<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Bottom right, where every prompt appears, and above the controls while they show. */
	let { over = false, children }: { over?: boolean; children: Snippet } = $props();
</script>

<div class={['corner', { over }]}>{@render children()}</div>

<style>
	.corner {
		position: absolute;
		right: var(--right);
		bottom: max(36px, env(safe-area-inset-bottom));
		z-index: 3;
		max-width: calc(100% - 2 * var(--side));
	}
	.over {
		bottom: 164px;
	}
	:global(.phone) .corner {
		bottom: 22px;
	}
	:global(.phone) .over {
		bottom: 132px;
	}
	:global(.upright) .corner {
		bottom: 150px;
	}
	:global(.upright) .over {
		bottom: 220px;
	}
</style>
