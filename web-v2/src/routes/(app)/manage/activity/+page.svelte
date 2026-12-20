<script lang="ts">
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import { Tabs } from '@koblibs/ui';
	import JobsPanel from '#lib/manage/JobsPanel.svelte';
	import ActivityLog from '#lib/manage/ActivityLog.svelte';
	import ChatLogs from '#lib/manage/ChatLogs.svelte';
	import { setQuery } from '#lib/manage/query.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();

	const tabs = $derived([
		{ id: 'jobs', label: 'Jobs' },
		{ id: 'log', label: 'Library log' },
		...(auth.isAdmin ? [{ id: 'chat', label: 'Chat logs' }] : [])
	]);
	let tab = $derived(data.tab);
	$effect(() => {
		if (tab !== data.tab)
			void setQuery({
				tab: tab === 'jobs' ? null : tab,
				status: null,
				routine: null,
				q: null,
				transport: null,
				user: null
			});
	});
</script>

<svelte:head><title>Activity · kobbler</title></svelte:head>

<div class="page">
	<ManageHeader title="Jobs and activity" />
	<div class="tabs"><Tabs {tabs} bind:value={tab} label="Activity sections" /></div>
	<div class="panel" role="tabpanel" id="panel-{data.tab}" aria-labelledby="tab-{data.tab}">
		{#if data.tab === 'jobs'}
			<JobsPanel
				jobs={data.jobs}
				counts={data.counts}
				status={data.status}
				routine={data.routine}
			/>
		{:else if data.tab === 'log'}
			<ActivityLog log={data.log} />
		{:else if data.tab === 'chat'}
			<ChatLogs chat={data.chat} users={data.users} filters={data.filters} />
		{/if}
	</div>
</div>

<style>
	.tabs {
		margin-bottom: 16px;
		--gutter: 0px;
	}
	@media (max-width: 699px) {
		.tabs {
			margin-bottom: 10px;
		}
	}
</style>
