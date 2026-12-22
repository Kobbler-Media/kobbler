<script lang="ts">
	import Check from '@lucide/svelte/icons/check';

	let { on, label, onclick }: { on: boolean; label: string; onclick: (e: MouseEvent) => void } =
		$props();
</script>

<button type="button" class="tick" aria-pressed={on} aria-label={label} {onclick}>
	<span class={['mark', { on }]}>
		{#if on}<Check size={14} strokeWidth={3.2} aria-hidden="true" />{/if}
	</span>
</button>

<style>
	.tick {
		flex: none;
		width: var(--hit);
		height: var(--hit);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.mark {
		width: 22px;
		height: 22px;
		border-radius: 7px;
		border: 2px solid var(--text-xlo);
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--on-action);
	}
	.mark.on {
		background: var(--action);
		border-color: var(--action);
	}
</style>
