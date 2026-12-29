<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import type { CalendarItem } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { appLink } from '#lib/media/links.js';
	import { episodeLabel } from '#lib/media/format.js';

	/** One day's releases, as rows. */
	let { items }: { items: CalendarItem[] } = $props();
</script>

<ul>
	{#each items as it (it.id)}
		<li>
			<a href={appLink(it.link)}>
				<span class="thumb"><Art src={it.image_url} seed={it.title} /></span>
				<span class="text">
					<strong>{it.title}</strong>
					{#if it.subtitle}<span class="sub">{episodeLabel(it.subtitle)}</span>{/if}
				</span>
				{#if it.watched || it.in_library}
					<span class="have">
						<Check size={14} strokeWidth={2.6} />{it.watched ? 'Watched' : 'In library'}
					</span>
				{/if}
			</a>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: 8px;
	}
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 12px 8px 8px;
		border-radius: var(--r2);
		background: var(--elev1);
	}
	a:hover {
		background: var(--elev2);
	}
	.thumb {
		flex: none;
		width: 40px;
		height: 60px;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	strong,
	.sub {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sub {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.have {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--ok);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
</style>
