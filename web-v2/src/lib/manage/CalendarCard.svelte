<script lang="ts">
	import type { CalendarItem } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { appLink } from '#lib/media/links.js';
	import { episodeLabel } from '#lib/media/format.js';

	let { item }: { item: CalendarItem } = $props();
</script>

<a class="card" href={appLink(item.link)}>
	<Art src={item.image_url} alt="" seed={item.title} ratio="2 / 3" />
	<span class="scrim">
		<strong>{item.title}</strong>
		{#if item.subtitle}<span>{episodeLabel(item.subtitle)}</span>{/if}
	</span>
</a>

<style>
	.card {
		position: relative;
		display: block;
		border-radius: var(--r2);
		overflow: hidden;
		background: var(--elev1);
	}
	.card:hover {
		outline: 2px solid var(--action);
		outline-offset: 2px;
	}
	.scrim {
		position: absolute;
		inset: auto 0 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 28px 10px 8px;
		background: linear-gradient(to top, color-mix(in srgb, black 85%, transparent), transparent);
		color: var(--cover-text);
		font-size: var(--fs-xs);
		line-height: 1.3;
	}
	strong {
		font-size: var(--fs-sm);
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	.scrim span {
		opacity: 0.85;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
