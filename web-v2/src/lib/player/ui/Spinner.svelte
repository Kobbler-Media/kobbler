<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
</script>

<div role="status" aria-label="Loading"><LoaderCircle size={44} /></div>

<style>
	div {
		position: absolute;
		inset: 0;
		z-index: 1;
		display: grid;
		place-items: center;
		pointer-events: none;
		/* A short wait is not worth a flash. */
		animation: arrive 0.2s 0.5s backwards;
	}
	div :global(svg) {
		animation: spin 1s linear infinite;
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		div :global(svg) {
			animation: none;
		}
	}
</style>
