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

	let loaded = $state(false);
	let failed = $state(false);

	$effect(() => {
		void src;
		loaded = false;
		failed = false;
	});

	const hue = $derived(
		[...(seed || alt || 'x')].reduce((h, c) => (h * 33 + c.charCodeAt(0)) % 360, 40)
	);
</script>

<span class="art" style:aspect-ratio={ratio} style:--h={hue}>
	{#if src && !failed}
		<img
			{src}
			{alt}
			loading={eager ? 'eager' : 'lazy'}
			decoding="async"
			class:loaded
			style:object-fit={fit}
			style:object-position={position}
			onload={(e) => {
				loaded = true;
				onload?.(e.currentTarget as HTMLImageElement);
			}}
			onerror={() => (failed = true)}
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
