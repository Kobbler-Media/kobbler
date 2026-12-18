<script lang="ts">
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import { Tabs } from '@koblibs/ui';
	import HealthStatus from '#lib/manage/HealthStatus.svelte';
	import PlaybackReports from '#lib/manage/PlaybackReports.svelte';
	import ProxyLogs from '#lib/manage/ProxyLogs.svelte';
	import { setQuery } from '#lib/manage/query.js';

	let { data } = $props();

	const tabs = [
		{ id: 'status', label: 'Status' },
		{ id: 'playback', label: 'Playback reports' },
		{ id: 'proxy', label: 'Kobo log' }
	];
	let tab = $state('status');
	$effect(() => {
		tab = data.tab;
	});
	$effect(() => {
		if (tab !== data.tab) void setQuery({ tab: tab === 'status' ? null : tab, q: null, alerts: null });
	});
</script>

<svelte:head><title>Server health · kobbler</title></svelte:head>

<div class="page">
	<ManageHeader title="Server health" />
	<div class="tabs"><Tabs {tabs} bind:value={tab} label="Health sections" /></div>
	<div role="tabpanel" id="panel-{data.tab}" aria-labelledby="tab-{data.tab}">
		{#if data.tab === 'status'}
			<HealthStatus search={data.search} nas={data.nas} vision={data.vision} chat={data.chat} jobs={data.jobs} dev={data.dev} />
		{:else if data.tab === 'playback'}
			<PlaybackReports reports={data.reports} />
		{:else if data.tab === 'proxy'}
			<ProxyLogs proxy={data.proxy} query={data.query} filter={data.filter} alerts={data.alerts} />
		{/if}
	</div>
</div>

<style>
	.tabs {
		margin-bottom: 20px;
		--gutter: 0px;
	}
</style>
