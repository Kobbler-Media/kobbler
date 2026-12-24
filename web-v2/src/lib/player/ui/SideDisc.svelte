<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Buttons at the edge of a phone's picture, where the thumbs already are. */
	let { edge, children }: { edge: 'left' | 'right'; children: Snippet } = $props();
</script>

<div class={['disc', edge]}>{@render children()}</div>

<style>
	.disc {
		pointer-events: auto;
		position: absolute;
		top: 50%;
		display: grid;
		transform: translateY(-60%);
		border-radius: var(--pill);
		background: rgb(27 24 18 / 0.7);
	}
	.left {
		left: calc(var(--left) - 8px);
	}
	.right {
		right: calc(var(--right) - 8px);
	}
	.disc :global(.ic) {
		width: 60px;
		height: 60px;
	}
</style>
