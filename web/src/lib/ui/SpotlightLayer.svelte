<script lang="ts">
	import { untrack } from 'svelte';
	import { spotlight } from '#lib/state/spotlight.svelte.js';
	import type { Art } from '#lib/home/art.js';

	let {
		scrim = false,
		quiet = false
	}: {
		scrim?: boolean;
		/** Words lie all over the picture, not only beside it. */
		quiet?: boolean;
	} = $props();

	interface Layer {
		key: number;
		art: Art;
		/** Already on screen before this page opened, so it doesn't fade in again. */
		still: boolean;
		/** Drawn while the page is scrolled, when no hero needs the foot of the screen: on a phone
		 *  the picture then fills it behind the rows. */
		tall: boolean;
	}

	// Each layer is opaque edge to edge (tint, masked picture, shade), so fading one in over the
	// last animates only opacity and leaves nothing of the old one to show through.
	let layers = $state.raw<Layer[]>(
		spotlight.art ? [{ key: 0, art: spotlight.art, still: true, tall: false }] : []
	);
	let n = 0;

	$effect(() => {
		const art = spotlight.art;
		if (!art) return;
		untrack(() => {
			const top = layers.at(-1)?.art;
			if (top && (top === art || (art.img && top.img?.src === art.img.src))) return;
			layers = [...layers, { key: ++n, art, still: false, tall: scrim }];
		});
	});

	/** A layer that has finished fading in covers everything under it. */
	function settle(key: number) {
		layers = layers.slice(layers.findIndex((l) => l.key === key));
	}

	const picture = (img: HTMLImageElement) => (node: HTMLElement) => node.replaceChildren(img);
</script>

<div class={['spot', { quiet }]} aria-hidden="true">
	{#each layers as l (l.key)}
		<div
			class={['layer', { still: l.still, tall: l.tall }]}
			style:--tint={l.art.tint ?? 'var(--bg)'}
			onanimationend={() => settle(l.key)}
		>
			{#if l.art.img}<div
					class={['pic', { faint: l.art.faint }]}
					{@attach picture(l.art.img)}
				></div>{/if}
			<div class="fade"></div>
		</div>
	{/each}
	<div class={['scrim', { on: scrim }]}></div>
</div>

<style>
	.spot {
		position: fixed;
		inset: 0;
		z-index: var(--z-spotlight);
		background: var(--bg);
		pointer-events: none;
		overflow: hidden;
	}
	.layer {
		--page: var(--tint);
		position: absolute;
		inset: 0;
		background: var(--page);
		animation: show 0.55s ease-in-out;
	}
	/* Tints are dark; paper only takes a hint of one, or its dark text would vanish. */
	:global([data-theme='light']) .layer {
		--page: color-mix(in srgb, var(--tint) 14%, var(--bg));
	}
	.layer.still {
		animation: none;
	}
	@keyframes show {
		from {
			opacity: 0;
		}
	}
	.pic {
		position: absolute;
		top: 0;
		right: 0;
		width: max(72%, 900px);
		height: clamp(520px, 36vw + 80px, 940px);
		opacity: var(--art-op);
		mask-image:
			linear-gradient(to right, transparent 0%, black 38%),
			linear-gradient(to bottom, black 45%, transparent 100%);
		mask-composite: intersect;
	}
	.pic.faint {
		opacity: calc(var(--art-op) * 0.35);
	}
	.quiet .pic {
		opacity: calc(var(--art-op) * 0.42);
	}
	.quiet .layer {
		--page: color-mix(in srgb, var(--tint) 55%, var(--bg));
	}
	.pic :global(img) {
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 30%;
	}
	.fade {
		position: absolute;
		inset: 0;
		background:
			linear-gradient(
				to right,
				color-mix(in srgb, var(--page) 95%, transparent) 0%,
				transparent 62%
			),
			linear-gradient(
				to bottom,
				transparent 0,
				transparent clamp(280px, 24vw, 520px),
				color-mix(in srgb, var(--page) 55%, transparent) clamp(410px, 32vw, 720px),
				var(--page) clamp(520px, 36vw + 80px, 940px)
			);
	}
	.scrim {
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--bg) 66%, transparent);
		opacity: 0;
		transition: opacity 0.4s var(--ease);
	}
	.scrim.on {
		opacity: 1;
	}
	@media (max-width: 700px) {
		.pic {
			width: 100%;
			height: max(340px, 46svh);
			mask-image: linear-gradient(to bottom, black 45%, transparent 100%);
		}
		.fade {
			background: linear-gradient(
				to bottom,
				transparent 30%,
				color-mix(in srgb, var(--page) 70%, transparent) 65%,
				var(--page)
			);
			height: max(340px, 46svh);
		}
		.tall .pic {
			height: 100%;
			mask-image: none;
		}
		.tall .fade {
			height: 100%;
			background: linear-gradient(
				to bottom,
				transparent 30%,
				color-mix(in srgb, var(--page) 72%, transparent) 60%,
				color-mix(in srgb, var(--page) 94%, transparent)
			);
		}
		.scrim {
			background: color-mix(in srgb, var(--bg) 50%, transparent);
		}
	}
</style>
