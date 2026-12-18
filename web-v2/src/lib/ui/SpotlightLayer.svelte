<script lang="ts">
	import { spotlight } from '#lib/state/spotlight.svelte.js';
	import { tintOf } from '#lib/media/tint.js';

	let { scrim = false }: { scrim?: boolean } = $props();

	// Two stacked layers crossfade: the incoming one fades in over the last.
	let layers = $state<{ src: string; key: number }[]>([]);
	let n = 0;

	$effect(() => {
		const src = spotlight.tile?.backdrop ?? spotlight.tile?.poster;
		if (!src || layers.at(-1)?.src === src) return;
		layers = [...layers.slice(-1), { src, key: ++n }];
	});
</script>

<div class="spot" style:--tint={spotlight.tint ?? 'var(--bg)'} aria-hidden="true">
	{#each layers as l (l.key)}
		<img
			src={l.src}
			alt=""
			class="layer"
			onload={(e) => {
				const t = tintOf(e.currentTarget as HTMLImageElement);
				if (t) spotlight.tint = t;
				(e.currentTarget as HTMLImageElement).classList.add('in');
			}}
		/>
	{/each}
	<div class="fade"></div>
	<div class="scrim" class:on={scrim}></div>
</div>

<style>
	.spot {
		position: fixed;
		inset: 0;
		z-index: var(--z-spotlight);
		background: var(--tint);
		transition: background 0.6s var(--ease);
		pointer-events: none;
		overflow: hidden;
	}
	.layer {
		position: absolute;
		top: 0;
		right: 0;
		width: max(72%, 900px);
		height: clamp(560px, 40vw + 80px, 980px);
		object-fit: cover;
		object-position: 50% 30%;
		opacity: 0;
		transition: opacity 0.6s var(--ease);
		mask-image:
			linear-gradient(to right, transparent 0%, black 38%),
			linear-gradient(to bottom, black 45%, transparent 100%);
		mask-composite: intersect;
	}
	.layer:global(.in) {
		opacity: var(--art-op);
	}
	.fade {
		position: absolute;
		inset: 0;
		background:
			linear-gradient(
				to right,
				color-mix(in srgb, var(--tint) 95%, transparent) 0%,
				transparent 62%
			),
			linear-gradient(
				to bottom,
				transparent 0,
				transparent clamp(300px, 26vw, 560px),
				color-mix(in srgb, var(--tint) 55%, transparent) clamp(440px, 34vw, 760px),
				var(--tint) clamp(560px, 40vw + 80px, 980px)
			);
		transition: background 0.6s var(--ease);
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
		.layer {
			width: 100%;
			height: 70vh;
			mask-image: linear-gradient(to bottom, black 50%, transparent 100%);
		}
	}
</style>
