<script lang="ts" module>
	/** What is drawn over the picture, which decides how it is darkened. */
	export type Scene =
		'controls' | 'picture' | 'list' | 'menu' | 'peek' | 'starting' | 'changing' | 'failed';
</script>

<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import type { Snippet } from 'svelte';
	import type { LivetvTint } from '#lib/api/types.js';
	import { tintVars } from '#lib/livetv/tint.js';
	import type { PlayerLayout } from './layout.svelte.js';

	/** The whole player: always dark, tinted by what is playing. */
	let {
		layout,
		label,
		tint,
		scene,
		picture,
		children,
		onstir
	}: {
		layout: PlayerLayout;
		label: string;
		tint: LivetvTint | null;
		scene: Scene;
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
	class={['player', scene, { phone: layout.phone, upright: layout.upright }]}
	data-theme="dark"
	style={tintVars(tint)}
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
		--deep: hsl(var(--h) var(--s) 6%);
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: black;
		color: var(--text-hi);
		user-select: none;
	}
	/* The page behind reserves a scrollbar, which would leave a strip of it showing. */
	:global(html:has(.player)) {
		scrollbar-gutter: auto;
	}
	/* At the bottom they would cover the button that was just pressed. */
	:global(html:has(.player) .toaster) {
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
			linear-gradient(rgb(0 0 0 / 0.67), transparent 22%),
			linear-gradient(
				transparent 48%,
				hsl(var(--h) var(--s) 7% / 0.76) 72%,
				hsl(var(--h) var(--s) 6% / 0.94) 90%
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
			linear-gradient(rgb(0 0 0 / 0.73), transparent 30%),
			linear-gradient(
				transparent 52%,
				hsl(var(--h) var(--s) 7% / 0.75) 76%,
				hsl(var(--h) var(--s) 6% / 0.93) 94%
			);
	}
	.list .shade {
		background: linear-gradient(
			transparent 24%,
			hsl(var(--h) var(--s) 7% / 0.82) 56%,
			hsl(var(--h) var(--s) 6% / 0.96) 84%
		);
	}
	.menu .shade {
		background:
			linear-gradient(rgb(0 0 0 / 0.73), transparent 30%),
			linear-gradient(
				transparent 34%,
				hsl(var(--h) var(--s) 7% / 0.8) 62%,
				hsl(var(--h) var(--s) 6% / 0.97) 86%
			);
	}
	.peek .shade {
		background: linear-gradient(90deg, hsl(var(--h) var(--s) 7% / 0.92) 22%, transparent 62%);
	}
	.upright.peek .shade {
		background: hsl(var(--h) var(--s) 7% / 0.8);
	}
	.starting .shade {
		background: linear-gradient(
			90deg,
			hsl(var(--h) var(--s) 7% / 0.86),
			hsl(var(--h) var(--s) 7% / 0.25)
		);
	}
	.changing .shade {
		background: linear-gradient(transparent 55%, hsl(var(--h) var(--s) 7% / 0.9) 82%);
	}
	.failed .shade {
		background: hsl(var(--h) var(--s) 7% / 0.8);
	}
	@media (prefers-reduced-motion: reduce) {
		.shade {
			transition: none !important;
		}
	}
</style>
