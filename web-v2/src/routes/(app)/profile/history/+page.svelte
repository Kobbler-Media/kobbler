<script lang="ts">
	import { Tabs } from '@koblibs/ui';
	import WatchedList from '#lib/history/WatchedList.svelte';
	import StremioImport from '#lib/history/StremioImport.svelte';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	let tab = $state('watched');
	const tabs = $derived([
		{ id: 'watched', label: 'Watched' },
		...(data.stremio.linked ? [{ id: 'stremio', label: 'Bring in from Stremio' }] : [])
	]);
</script>

<svelte:head><title>Watch history · kobbler</title></svelte:head>

<div class="page narrow">
	<header class="page-head">
		<div>
			<a class="back muted" href={link('/profile')}>Your profile</a>
			<h1>Watch history</h1>
			<p class="muted">
				What For you learns from. Leave out titles someone else watched on your profile, or clear
				them.
			</p>
		</div>
	</header>
	{#if tabs.length > 1}<div class="tabs">
			<Tabs {tabs} bind:value={tab} label="Watch history" />
		</div>{/if}
	<div
		role="tabpanel"
		id="panel-{tab}"
		aria-labelledby={tabs.length > 1 ? `tab-${tab}` : undefined}
	>
		{#if tab === 'stremio'}
			<StremioImport initial={data.stremio.items} />
		{:else}
			<WatchedList initial={data.watched} />
		{/if}
	</div>
</div>

<style>
	.narrow {
		max-width: 1000px;
		padding-bottom: 120px;
	}
	.back {
		font-size: var(--fs-sm);
	}
	.tabs {
		--gutter: 0;
		margin-bottom: 20px;
	}
</style>
