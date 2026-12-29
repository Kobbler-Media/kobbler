<script lang="ts">
	import type { Snippet } from 'svelte';
	import X from '@lucide/svelte/icons/x';

	let { label, onhide, children }: { label: string; onhide: () => void; children: Snippet } =
		$props();
</script>

<div class="hideable">
	{@render children()}
	<button class="hide" aria-label={label} title={label} onclick={onhide}>
		<X size={16} strokeWidth={2.4} />
	</button>
</div>

<style>
	.hideable {
		position: relative;
		flex: none;
		scroll-snap-align: start;
	}
	.hide {
		position: absolute;
		top: 8px;
		left: 8px;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: rgba(12, 10, 8, 0.72);
		color: var(--cover-text);
		opacity: 0;
		transition:
			opacity 0.15s,
			transform 0.2s var(--ease);
	}
	/* A 44px hit area around the smaller visible disc. */
	.hide::before {
		content: '';
		position: absolute;
		inset: -6px;
	}
	.hideable:hover .hide,
	.hideable:focus-within .hide {
		opacity: 1;
		transform: translateY(-3px);
	}
	.hide:hover {
		background: rgba(12, 10, 8, 0.9);
	}
	@media (hover: none) {
		.hide {
			opacity: 1;
		}
	}
</style>
