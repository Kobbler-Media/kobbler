<script module lang="ts">
	const known = new Map<string, { square: boolean; tint?: string }>();
</script>

<script lang="ts">
	import { tintOf } from '#lib/media/tint.js';
	import Art from './Art.svelte';

	/** An audiobook cover in a poster's shape: a book-shaped one fills it, a square one sits whole on
	 *  a tint of its own colours. */
	let { src, seed, eager }: { src?: string | null; seed: string; eager?: boolean } = $props();

	let measured = $state<{ src: string; square: boolean; tint?: string }>();
	const look = $derived(measured?.src === src ? measured : src ? known.get(src) : undefined);

	function measure(img: HTMLImageElement) {
		if (!src || known.has(src)) return;
		const square = img.naturalWidth / img.naturalHeight > 0.8;
		const found = { square, tint: square ? tintOf(img) : undefined };
		known.set(src, found);
		measured = { src, ...found };
	}
</script>

<div class={['cover', { tinted: !!look?.tint }]} style:--tint={look?.tint}>
	<Art
		{src}
		alt=""
		ratio="2 / 3"
		fit={look?.square ? 'contain' : 'cover'}
		{seed}
		{eager}
		onload={measure}
	/>
</div>

<style>
	.tinted :global(.art) {
		background: var(--tint);
	}
</style>
