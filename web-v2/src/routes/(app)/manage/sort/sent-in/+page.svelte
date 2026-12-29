<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { page } from '$app/state';
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import ArrivedSection from '#lib/settings/roots/sort/ArrivedSection.svelte';
	import { link } from '#lib/shell/link.js';
	import { plural } from '#lib/settings/roots/detail/labels.js';

	let left = $state<number | null>(null);
</script>

<svelte:head><title>Sent in · To sort · kobbler</title></svelte:head>

<div class="page">
	<ManageHeader title="Sent in" />
	<p class="meta">
		<a class="back" href={link('/manage/sort')}><ChevronLeft size={18} /> To sort</a>
		{#if left !== null}<span class="muted">
				{left ? `${plural(left, 'book')} waiting` : 'Nothing waiting'}
			</span>{/if}
	</p>

	<ArrivedSection oncount={(n) => (left = n)} open={page.url.searchParams.get('item')} />
</div>

<style>
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		color: var(--text-lo);
		font-weight: 600;
	}
	.meta {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 16px;
		margin: -8px 0 12px;
	}
</style>
