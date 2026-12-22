<script lang="ts">
	import type { Snippet } from 'svelte';
	import Art from '#lib/ui/Art.svelte';

	/** One line of a manage list: a dense table row on wide screens that stacks
	 *  title over status and actions on phones. */
	let {
		title,
		href,
		sub,
		art,
		artRatio = '2 / 3',
		noArt = false,
		pill,
		actions,
		children,
		tone
	}: {
		title: string;
		href?: string | null;
		sub?: string;
		art?: string | null;
		artRatio?: string;
		noArt?: boolean;
		pill?: Snippet;
		actions?: Snippet;
		children?: Snippet;
		tone?: 'bad' | 'dim';
	} = $props();
</script>

<li class={['row', tone ?? '', { 'no-art': noArt }]}>
	{#if !noArt}
		<span class="thumb" style:aspect-ratio={artRatio}><Art src={art} alt="" seed={title} /></span>
	{/if}
	<div class="main">
		{#if href}<a class="title" {href}>{title}</a>{:else}<span class="title">{title}</span>{/if}
		{#if sub}<span class="sub">{sub}</span>{/if}
		{#if children}<div class="extra">{@render children()}</div>{/if}
	</div>
	{#if pill}<div class="pill-cell">{@render pill()}</div>{/if}
	{#if actions}<div class="acts">{@render actions()}</div>{/if}
</li>

<style>
	.row {
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) auto auto;
		grid-template-areas: 'art main pill acts';
		align-items: center;
		gap: 4px 16px;
		padding: 10px 12px;
		border-bottom: 1px solid var(--line-soft);
	}
	.row.no-art {
		grid-template-columns: minmax(0, 1fr) auto auto;
		grid-template-areas: 'main pill acts';
	}
	.row:hover {
		background: color-mix(in srgb, var(--elev1) 70%, transparent);
	}
	.row.dim .main {
		opacity: 0.7;
	}
	.thumb {
		grid-area: art;
		display: block;
		width: 44px;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.main {
		grid-area: main;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.title {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a.title:hover {
		color: var(--action);
	}
	.sub {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.extra {
		font-size: var(--fs-sm);
		color: var(--text-md);
		min-width: 0;
	}
	.row.bad .extra {
		color: var(--err);
	}
	.pill-cell {
		grid-area: pill;
	}
	.acts {
		grid-area: acts;
		display: flex;
		gap: 4px;
		align-items: center;
		justify-content: flex-end;
	}
	@media (max-width: 699px) {
		.row {
			grid-template-columns: 44px minmax(0, 1fr) auto;
			grid-template-areas:
				'art main acts'
				'art pill acts';
			gap: 4px 12px;
			padding: 10px 0;
		}
		.row.no-art {
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-areas:
				'main acts'
				'pill acts';
		}
		.pill-cell > :global(*) {
			min-height: 0;
			padding: 0;
			border: 0;
			background: none;
			line-height: 18px;
		}
		.title {
			display: -webkit-box;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			-webkit-box-orient: vertical;
			white-space: normal;
		}
	}
</style>
