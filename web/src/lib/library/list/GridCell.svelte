<script lang="ts">
	import { longpress } from '@koblibs/ui';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import SelectDot from '#lib/ui/SelectDot.svelte';
	import type { Tile } from '#lib/media/tile.js';

	/** One poster that can be ticked: the circle or a long press starts, then a tap anywhere adds. */
	let {
		tile,
		badge = 'library',
		covers = false,
		checked = false,
		active = false,
		ontoggle
	}: {
		tile: Tile;
		badge?: 'library' | 'discover' | 'none';
		covers?: boolean;
		checked?: boolean;
		active?: boolean;
		/** Left out when there is nothing to do with a selection. */
		ontoggle?: (shift: boolean) => void;
	} = $props();
</script>

<!-- The circle is the control; this only widens its target once something is ticked. -->
<div
	class={['cell', { selectable: !!ontoggle, checked }]}
	{@attach longpress(() => {
		if (!active) ontoggle?.(false);
	})}
	onclickcapture={(e) => {
		if (!active || (e.target as HTMLElement).closest('[role=checkbox]')) return;
		e.preventDefault();
		e.stopPropagation();
		ontoggle?.(e.shiftKey);
	}}
>
	<PosterCard {tile} badge={active ? 'none' : badge} {covers} />
	{#if ontoggle}<SelectDot {checked} {active} label={tile.title} {ontoggle} />{/if}
</div>

<style>
	.cell {
		position: relative;
		border-radius: var(--r2);
	}
	.checked {
		outline: 3px solid var(--action);
		outline-offset: 2px;
	}
	.selectable {
		-webkit-touch-callout: none;
	}
</style>
