<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import BookmarkIcon from '@lucide/svelte/icons/bookmark';
	import Art from '#lib/ui/Art.svelte';
	import type { ResultItem } from '#lib/shell/palette/results.js';

	let { item }: { item: ResultItem } = $props();
</script>

<li>
	<a class="row" href={item.href}>
		<span class="thumb" class:round={item.round}>
			<Art src={item.thumb} alt="" ratio={item.round ? '1 / 1' : '2 / 3'} seed={item.title} />
		</span>
		<span class="text">
			<strong>{item.title}</strong>
			{#if item.detail}<span class="muted">{item.detail}</span>{/if}
		</span>
		{#if item.status}
			<span
				class="st"
				title={item.status === 'library' ? 'In your library' : 'Wanted'}
				aria-label={item.status === 'library' ? 'In your library' : 'Wanted'}
			>
				{#if item.status === 'library'}<Check size={16} />{:else}<BookmarkIcon size={15} />{/if}
			</span>
		{/if}
		<span class="kind">{item.kind}</span>
	</a>
</li>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 64px;
		padding: 8px 10px;
		border-radius: var(--r2);
	}
	.row:hover {
		background: var(--elev1);
	}
	.thumb {
		flex: none;
		width: 40px;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.thumb.round {
		border-radius: 50%;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.text > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.st {
		color: var(--ok);
		display: grid;
	}
	.kind {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		min-width: 72px;
		text-align: right;
	}
</style>
