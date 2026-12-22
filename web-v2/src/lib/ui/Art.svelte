<script module lang="ts">
	/** Everything shown once this session: a card scrolled away and back appears at once. */
	const shown = new Set<string>();
</script>

<script lang="ts">
	/** An image that fades in and falls back to a flat tint derived from the
	 *  title when the art is missing or fails, never an emoji or blur. */
	let {
		src,
		alt = '',
		ratio,
		fit = 'cover',
		position = 'center',
		eager = false,
		seed = '',
		onload
	}: {
		src?: string | null;
		alt?: string;
		ratio?: string;
		fit?: 'cover' | 'contain';
		position?: string;
		eager?: boolean;
		seed?: string;
		onload?: (img: HTMLImageElement) => void;
	} = $props();

	// Remembered per src, not reset by an effect: a list refresh hands in a new tile with the same
	// src, and the browser fires no second load event to bring a reset image back.
	let loadedSrc = $state<string>();
	let failedSrc = $state<string>();

	const hue = $derived(
		[...(seed || alt || 'x')].reduce((h, c) => (h * 33 + c.charCodeAt(0)) % 360, 40)
	);
</script>

<span class="art" style:aspect-ratio={ratio} style:--h={hue}>
	{#if src && failedSrc !== src}
		<img
			{src}
			{alt}
			loading={eager ? 'eager' : 'lazy'}
			fetchpriority={eager ? 'high' : undefined}
			decoding="async"
			class={{ loaded: loadedSrc === src || shown.has(src) }}
			style:object-fit={fit}
			style:object-position={position}
			onload={(e) => {
				loadedSrc = src ?? undefined;
				if (src) shown.add(src);
				onload?.(e.currentTarget as HTMLImageElement);
			}}
			onerror={() => (failedSrc = src ?? undefined)}
		/>
	{/if}
</span>

<style>
	.art {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: linear-gradient(160deg, oklch(0.36 0.05 var(--h)), oklch(0.24 0.03 var(--h)));
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		transition: opacity 0.35s var(--ease);
	}
	img.loaded {
		opacity: 1;
	}
</style>
