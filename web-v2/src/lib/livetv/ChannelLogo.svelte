<script lang="ts">
	import { channelMark, fitMark } from './mark.js';

	let { name, logo, size = 44 }: { name: string; logo: string | null; size?: number } = $props();

	// Remembers which address failed rather than a flag, so a refreshed list doesn't retry it.
	let failed = $state<string | null>(null);
	const width = $derived(Math.round(size * 1.8));
	const mark = $derived(logo && failed !== logo ? null : channelMark(name));
	const fit = $derived(mark && fitMark(mark.text, width - 4, size - 4));
</script>

<span class="logo" style:width="{width}px" style:height="{size}px" aria-hidden="true">
	{#if mark && fit}
		<span
			class="mark"
			style:--h={mark.hue}
			style:font-size="{fit.size}px"
			style:-webkit-line-clamp={fit.lines}
		>
			{mark.text}
		</span>
	{:else}
		<img src={logo} alt="" loading="lazy" decoding="async" onerror={() => (failed = logo)} />
	{/if}
</span>

<style>
	.logo {
		display: grid;
		place-items: center;
		flex: none;
		border-radius: var(--r1);
		background: var(--elev2);
		overflow: hidden;
	}
	.logo:has(.mark) {
		background: none;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		padding: 4px;
	}
	.mark {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		max-width: 100%;
		overflow: hidden;
		font-family: var(--font-display);
		font-weight: 750;
		line-height: 1.08;
		letter-spacing: -0.015em;
		text-align: center;
		text-wrap: balance;
		color: color-mix(in srgb, hsl(var(--h) 80% 55%) 26%, var(--text-hi));
	}
</style>
