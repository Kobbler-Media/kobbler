<script lang="ts">
	import RotateCw from '@lucide/svelte/icons/rotate-cw';

	/** Words on a wide screen, only the arrow on a phone, where a row has no room for both. */
	let {
		label,
		disabled = false,
		onclick
	}: { label: string; disabled?: boolean; onclick: () => void } = $props();
</script>

<button class="btn btn-quiet btn-sm retry" title={label} aria-label={label} {disabled} {onclick}>
	<RotateCw size={16} />
	<span>{label}</span>
</button>

<style>
	@media (max-width: 699px) {
		span {
			display: none;
		}
		.retry {
			width: 40px;
			padding: 0;
			justify-content: center;
		}
	}
</style>
