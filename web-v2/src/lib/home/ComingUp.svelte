<script lang="ts">
	import type { UpcomingItem } from '#lib/api/index.js';
	import { comingLabel } from '#lib/manage/calendar.js';
	import { appLink } from '#lib/media/links.js';
	import { episodeLabel } from '#lib/media/format.js';
	import { link } from '#lib/shell/link.js';
	import Art from '#lib/ui/Art.svelte';
	import EndTile from '#lib/ui/EndTile.svelte';
	import Rail from '#lib/ui/Rail.svelte';

	let { items }: { items: UpcomingItem[] } = $props();
</script>

<div class="coming">
	<Rail title="Coming up">
		{#each items as c (c.id)}
			<a class="soon" href={appLink(c.link)}>
				<span class="thumb"><Art src={c.image_url} seed={c.title} /></span>
				<span class="text">
					<span class="day">{comingLabel(c.date)}</span>
					<strong>{c.title}</strong>
					{#if c.subtitle}<span class="sub">{episodeLabel(c.subtitle)}</span>{/if}
				</span>
			</a>
		{/each}
		<EndTile href={link('/calendar')} label="Calendar" />
	</Rail>
</div>

<style>
	.coming {
		--soon-h: 96px;
	}
	.soon {
		flex: none;
		display: flex;
		align-items: center;
		gap: 12px;
		width: clamp(250px, 19vw, 320px);
		height: var(--soon-h);
		padding-right: 12px;
		border-radius: var(--r2);
		overflow: hidden;
		background: color-mix(in srgb, var(--bg) 62%, transparent);
		scroll-snap-align: start;
		transition: background 0.15s;
	}
	.soon:hover {
		background: var(--elev2);
	}
	.thumb {
		flex: none;
		width: 64px;
		height: 100%;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.day {
		color: var(--acc-cal);
		font-size: var(--fs-xs);
		font-weight: 650;
	}
	strong {
		font-size: var(--fs-md);
		line-height: 1.25;
	}
	strong,
	.sub {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sub {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
</style>
