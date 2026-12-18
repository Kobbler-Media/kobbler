<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import { typeLabel } from '#lib/settings/roots/roots.js';
	import SortTab from '#lib/settings/roots/sort/SortTab.svelte';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const root = $derived(data.root);
	let left = $state<number | null>(null);
</script>

<svelte:head><title>{root.name || root.path} · To sort · kobbler</title></svelte:head>

<div class="page">
	<ManageHeader title={root.name || root.path} />
	<p class="meta">
		<a class="back" href={link('/manage/sort')}><ChevronLeft size={18} /> All folders</a>
		<span class="muted">
			{typeLabel(root.media_type)}{left !== null ? ` · ${left} to sort` : ''}
		</span>
	</p>

	<div class="panel">
		<SortTab {root} onchanged={(n) => (left = n)} />
	</div>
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
	.panel {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
