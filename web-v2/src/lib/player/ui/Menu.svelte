<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { useLayout } from './layout.svelte.js';
	import { overButton } from './thumb.js';

	/** Choices from one of the buttons. On a desktop they sit above the bar; on a phone they grow up
	 *  from the button itself, with the row still in place below. */
	let {
		id,
		label,
		width,
		phoneWidth,
		children
	}: {
		id: string;
		label: string;
		width: number;
		phoneWidth: number;
		children: Snippet;
	} = $props();

	const layout = useLayout();
	let at = $state.raw<{ left: number; bottom: number; maxHeight: number } | null>(null);
	let menu = $state<HTMLElement>();

	function place() {
		const root = layout.root?.getBoundingClientRect();
		const b = layout.button(id)?.getBoundingClientRect();
		if (!root || !b) return;
		const button = {
			left: b.left - root.left,
			right: b.right - root.left,
			top: b.top - root.top,
			bottom: b.bottom - root.top
		};
		const size = Math.min(phoneWidth, layout.width - 2 * layout.side);
		at = overButton(layout, button, size, layout.side);
	}
	$effect(() => {
		void [layout.width, layout.height, layout.phone];
		if (layout.phone) void tick().then(place);
	});
	// Opened on the choice in use. Once only: nothing may move under a thumb after that.
	$effect(() => {
		if (!menu || (layout.phone && !at)) return;
		for (const list of menu.querySelectorAll<HTMLElement>('[data-scrolls]')) {
			const on = list.querySelector<HTMLElement>('[aria-checked="true"]');
			list.scrollTop = on ? on.offsetTop + on.offsetHeight - list.clientHeight : list.scrollHeight;
		}
	});
</script>

<div
	bind:this={menu}
	class={['menu', { phone: layout.phone }]}
	role="dialog"
	aria-label={label}
	style:--menu-w="{width}px"
	style:--menu-phone="{phoneWidth}px"
	style:left={layout.phone && at ? `${at.left}px` : null}
	style:bottom={layout.phone && at ? `${at.bottom}px` : null}
	style:max-height={layout.phone && at ? `${at.maxHeight}px` : null}
	style:visibility={layout.phone && !at ? 'hidden' : null}
>
	{@render children()}
</div>

<style>
	.menu {
		position: absolute;
		right: var(--right);
		bottom: 164px;
		z-index: 4;
		width: min(var(--menu-w), calc(100% - 32px));
		max-height: min(560px, calc(100% - 216px));
		overflow-y: auto;
		padding: 10px;
		border-radius: 18px;
		background: var(--elev1);
		scrollbar-width: thin;
	}
	.phone {
		right: auto;
		display: flex;
		flex-direction: column;
		width: min(var(--menu-phone), calc(100% - 2 * var(--side)));
		overflow: hidden;
		padding: 6px;
	}
	.menu :global(h3) {
		margin: 8px 12px 4px;
		color: var(--text-md);
		font: 600 14px var(--font);
	}
	.phone :global(h3) {
		margin: 0;
		padding: 6px 8px 4px;
		font-size: 13.5px;
		line-height: 1.2;
	}
</style>
