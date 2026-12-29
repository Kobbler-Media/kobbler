<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, untrack } from 'svelte';
	import type { JobEvent } from '#lib/api/types.js';
	import FilesTab from '#lib/settings/roots/detail/FilesTab.svelte';
	import OrganiseTab from '#lib/settings/roots/detail/OrganiseTab.svelte';
	import OverviewTab from '#lib/settings/roots/detail/OverviewTab.svelte';
	import RootHeader from '#lib/settings/roots/detail/RootHeader.svelte';
	import { filterForStatus } from '#lib/settings/roots/sort/allFiles.js';
	import type { SortFilter } from '#lib/settings/roots/sort/inbox.js';
	import SortTab from '#lib/settings/roots/sort/SortTab.svelte';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { Tabs } from '@koblibs/ui';

	let { data } = $props();
	const root = $derived(data.root);

	const WAITING = ['pending', 'identified', 'unmatched', 'ambiguous', 'review'];
	let toSort = $state<number | null>(null);
	const counted = $derived(WAITING.reduce((n, s) => n + (data.counts[s] ?? 0), 0));
	const TABS = $derived([
		{ id: 'overview', label: 'Overview' },
		{ id: 'files', label: 'Files' },
		{ id: 'sort', label: 'To sort', count: toSort ?? counted },
		{ id: 'organise', label: 'Organise' }
	]);
	const initial = page.url.searchParams.get('tab');
	let tab = $state(
		['overview', 'files', 'sort', 'organise'].includes(initial ?? '')
			? (initial as string)
			: 'overview'
	);
	let filter = $state<SortFilter>();
	let version = $state(0);

	// Keep the tab in the address so reload and back land in the same place.
	$effect(() => {
		const t = tab;
		untrack(() => {
			const url = new URL(page.url.href);
			url.searchParams.set('tab', t);
			if (url.search !== page.url.search)
				void goto(url, { state: page.state, shallow: true, replace: true });
		});
	});

	// Scans, deletes and match jobs for this folder change its counts.
	const onJob = onDebounced(
		'job',
		(e: JobEvent) => {
			if (e.entity_id === root.id && (e.status === 'completed' || e.status === 'failed')) {
				void invalidateAll();
				version++;
			}
		},
		800
	);
	onDestroy(() => off('job', onJob));
</script>

<svelte:head><title>{root.name || root.path} · Library · Settings · kobbler</title></svelte:head>

<div class="root">
	<RootHeader {root} />
	<Tabs tabs={TABS} bind:value={tab} label="Folder sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'overview'}
			<OverviewTab
				{root}
				onfilter={(s) => {
					filter = filterForStatus(s);
					tab = 'files';
				}}
			/>
		{:else if tab === 'files'}
			<FilesTab {root} {filter} {version} />
		{:else if tab === 'sort'}
			<SortTab {root} onchanged={(n) => (toSort = n)} />
		{:else}
			<OrganiseTab {root} />
		{/if}
	</div>
</div>

<style>
	.root {
		min-width: 0;
	}
	.root :global(.tabs) {
		padding: 0;
		margin-bottom: 16px;
	}
	.panel {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
