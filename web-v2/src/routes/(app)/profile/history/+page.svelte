<script lang="ts">
	import { Tabs } from '@koblibs/ui';
	import WatchedList from '#lib/history/WatchedList.svelte';
	import StremioImport from '#lib/history/StremioImport.svelte';
	import ProfilePage from '#lib/profile/ProfilePage.svelte';

	let { data } = $props();
	let tab = $state('watched');
	const tabs = $derived([
		{ id: 'watched', label: 'Watched' },
		...(data.stremio.linked ? [{ id: 'stremio', label: 'Bring in from Stremio' }] : [])
	]);
</script>

<ProfilePage id="history" plain>
	{#if tabs.length > 1}<div class="tabs">
			<Tabs {tabs} bind:value={tab} label="Watch history" />
		</div>{/if}
	<div
		role="tabpanel"
		id="panel-{tab}"
		aria-labelledby={tabs.length > 1 ? `tab-${tab}` : undefined}
	>
		{#if tab === 'stremio'}
			<StremioImport
				initial={data.stremio.items}
				householdIsMine={data.stremio.household_is_mine}
			/>
		{:else}
			<WatchedList initial={data.watched} />
		{/if}
	</div>
</ProfilePage>

<style>
	.tabs {
		--gutter: 0;
		margin-bottom: 20px;
	}
</style>
