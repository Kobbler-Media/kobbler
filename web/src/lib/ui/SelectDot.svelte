<script lang="ts">
	import Check from '@lucide/svelte/icons/check';

	/** The circle that starts and extends a selection. Put it in a positioned parent with the
	 *  `selectable` class: it appears on hover or focus, and stays once `active`. */
	let {
		checked,
		active,
		label,
		ontoggle
	}: {
		checked: boolean;
		/** Something in this list is selected, so every circle shows. */
		active: boolean;
		label: string;
		ontoggle: (shift: boolean) => void;
	} = $props();
</script>

<button
	type="button"
	class={['dot', { shown: active || checked }]}
	role="checkbox"
	aria-checked={checked}
	aria-label="Select {label}"
	onclick={(e) => {
		e.preventDefault();
		e.stopPropagation();
		ontoggle(e.shiftKey);
	}}
>
	<span class="ring">
		{#if checked}<Check size={15} strokeWidth={3} />{/if}
	</span>
</button>

<style>
	.dot {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		width: var(--hit);
		height: var(--hit);
		display: grid;
		place-items: center;
		opacity: 0;
		transition: opacity 0.15s;
	}
	.dot.shown,
	.dot:focus-visible,
	:global(.selectable:hover) > .dot,
	:global(.selectable:focus-within) > .dot {
		opacity: 1;
	}
	/* Touch starts a selection with a long press; an invisible target would eat taps. */
	@media (hover: none) {
		.dot:not(.shown) {
			display: none;
		}
	}
	.ring {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		border: 2px solid var(--cover-text);
		background: rgba(12, 10, 8, 0.6);
		color: var(--on-action);
	}
	.dot[aria-checked='true'] .ring {
		background: var(--action);
		border-color: var(--action);
	}
</style>
