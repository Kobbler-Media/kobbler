<script lang="ts" module>
	/** What is drawn over the picture, which decides how it is darkened. */
	export type Scene =
		'controls' | 'picture' | 'list' | 'menu' | 'peek' | 'starting' | 'changing' | 'failed';
</script>

<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import type { Snippet } from 'svelte';
	import type { PlayerLayout } from './layout.svelte.js';

	/** The whole player: always dark. */
	let {
		layout,
		label,
		scene,
		away = false,
		picture,
		children,
		onstir
	}: {
		layout: PlayerLayout;
		label: string;
		scene: Scene;
		/** Only the small window shows it. */
		away?: boolean;
		picture: Snippet;
		children: Snippet;
		/** Someone is there. */
		onstir: () => void;
	} = $props();

	const coarse = new MediaQuery('(pointer: coarse)');
	$effect(() => {
		layout.touch = coarse.current;
	});
</script>

<div
	class={['player', scene, { phone: layout.phone, upright: layout.upright, away }]}
	data-theme="dark"
	style:--side="{layout.side}px"
	bind:this={layout.root}
	bind:clientWidth={layout.width}
	bind:clientHeight={layout.height}
	onpointermove={(e) => e.pointerType === 'mouse' && onstir()}
	role="application"
	aria-label={label}
>
	{@render picture()}
	<div class="shade"></div>
	{@render children()}
</div>

<style>
	.player {
		--left: max(var(--side), env(safe-area-inset-left));
		--right: max(var(--side), env(safe-area-inset-right));
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: black;
		color: var(--text-hi);
		user-select: none;
	}
	.player.away {
		display: none;
	}
	/* The page behind reserves a scrollbar, which would leave a strip of it showing. */
	:global(html:has(.player:not(.away))) {
		scrollbar-gutter: auto;
	}
	/* At the bottom they would cover the button that was just pressed. */
	:global(html:has(.player:not(.away)) .toaster) {
		top: calc(72px + env(safe-area-inset-top, 0px));
		bottom: auto;
	}
	.picture {
		cursor: none;
	}
	.player :global(.ic) {
		display: grid;
		flex: none;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
	}
	.player :global(.ic:hover:not(:disabled)) {
		background: rgb(255 255 255 / 0.14);
	}
	.player :global(.ic:disabled) {
		opacity: 0.35;
	}
	.phone :global(.ic) {
		width: 48px;
		height: 48px;
	}
	.shade {
		position: absolute;
		inset: 0;
		z-index: 1;
		background:
			linear-gradient(rgb(0 0 0 / 0.55), rgb(0 0 0 / 0.18) 13%, transparent 24%),
			linear-gradient(
				transparent 46%,
				rgb(0 0 0 / 0.2) 60%,
				rgb(0 0 0 / 0.58) 76%,
				rgb(0 0 0 / 0.8)
			);
		pointer-events: none;
	}
	.picture .shade {
		opacity: 0;
	}
	.controls .shade,
	.picture .shade {
		transition: opacity 0.2s;
	}
	.phone .shade {
		background:
			linear-gradient(rgb(0 0 0 / 0.6), rgb(0 0 0 / 0.22) 18%, transparent 32%),
			linear-gradient(
				transparent 46%,
				rgb(0 0 0 / 0.2) 61%,
				rgb(0 0 0 / 0.58) 78%,
				rgb(0 0 0 / 0.8)
			);
	}
	.list .shade {
		background: linear-gradient(transparent 20%, rgb(0 0 0 / 0.65) 54%, rgb(0 0 0 / 0.86) 84%);
	}
	.menu .shade {
		background:
			linear-gradient(rgb(0 0 0 / 0.6), rgb(0 0 0 / 0.22) 18%, transparent 32%),
			linear-gradient(transparent 28%, rgb(0 0 0 / 0.58) 62%, rgb(0 0 0 / 0.82) 86%);
	}
	.peek .shade {
		background: linear-gradient(90deg, rgb(0 0 0 / 0.92) 22%, transparent 62%);
	}
	.upright.peek .shade {
		background: rgb(0 0 0 / 0.8);
	}
	.starting .shade {
		background: linear-gradient(90deg, rgb(0 0 0 / 0.86), rgb(0 0 0 / 0.25));
	}
	.changing .shade {
		background: linear-gradient(transparent 55%, rgb(0 0 0 / 0.9) 82%);
	}
	.failed .shade {
		background: rgb(0 0 0 / 0.8);
	}
	@media (prefers-reduced-motion: reduce) {
		.shade {
			transition: none !important;
		}
	}
</style>
