<script lang="ts">
	import type { LivetvTint } from '#lib/api/types.js';
	import StarButton from './StarButton.svelte';
	import { tintVars } from './tint.js';

	/** A show as a picture: always on, or a followed programme on a guide channel. */
	let {
		title,
		image,
		tint,
		note,
		named = true,
		href,
		onclick
	}: {
		title: string;
		image: string | null;
		tint: LivetvTint | null;
		note?: string;
		/** Off where the art already carries the show's name. */
		named?: boolean;
		href?: string;
		onclick?: () => void;
	} = $props();
	let failed = $state<string | null>(null);
	const art = $derived(image !== failed ? image : null);
</script>

<div class="show" style={tintVars(tint)}>
	<svelte:element
		this={href ? 'a' : 'button'}
		class="hit"
		{href}
		{onclick}
		role={href ? undefined : 'button'}
	>
		{#if art}
			<img src={art} alt="" loading="lazy" decoding="async" onerror={() => (failed = art)} />
		{/if}
		<span class={{ 'sr-only': art && !named, scrim: art && named, plain: !art }}>
			{title}{note ? `, ${note}` : ''}
		</span>
	</svelte:element>
	<span class="star-at"><StarButton {title} match="title" /></span>
</div>

<style>
	.show {
		--star-off: #fff;
		--star-on: #f0be55;
		position: relative;
		flex: none;
		width: var(--show-w, 292px);
		aspect-ratio: var(--show-ratio, 292 / 164);
		border-radius: var(--show-r, 14px);
		overflow: clip;
		background: hsl(var(--h) var(--s) 26%);
		color: #fff;
	}
	.hit {
		display: block;
		width: 100%;
		height: 100%;
		text-align: left;
	}
	.hit:focus-visible {
		outline-offset: -3px;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.scrim {
		position: absolute;
		inset: auto 0 0;
		padding: 26px 14px 10px;
		background: linear-gradient(transparent, #000c);
		font-weight: 600;
	}
	.plain {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: flex-end;
		padding: 10px 14px;
		overflow: hidden;
		font-weight: 600;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.star-at {
		position: absolute;
		top: 0;
		right: 0;
		filter: drop-shadow(0 1px 3px #000c);
	}
	@media (hover: hover) {
		.star-at:not(:has([aria-pressed='true'])) {
			opacity: 0;
		}
		.show:hover .star-at,
		.star-at:focus-within {
			opacity: 1;
		}
	}
</style>
