<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { syncLivetvGuide } from '#lib/api/livetv.js';
	import type { JobEvent } from '#lib/api/types.js';
	import { ActionRow, SectionCard, SettingRow } from '@koblibs/ui';
	import ConfigSection from '#lib/settings/ConfigSection.svelte';
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import AddTuner from '#lib/settings/livetv/AddTuner.svelte';
	import IptvExtras from '#lib/settings/livetv/IptvExtras.svelte';
	import IptvSources from '#lib/settings/livetv/IptvSources.svelte';
	import { refreshesLivetv } from '#lib/settings/livetv/refresh.js';
	import TunerList from '#lib/settings/livetv/TunerList.svelte';
	import { link } from '#lib/shell/link.js';
	import { off, on, onDebounced } from '#lib/state/events.svelte.js';

	let { data } = $props();

	const reload = () => void invalidateAll();
	const onJob = on('job', (e: JobEvent) => {
		if (refreshesLivetv(e)) reload();
	});
	const onLease = onDebounced('livetv_lease_changed', reload, 1000, 5000);
	onDestroy(() => {
		off('job', onJob);
		off('livetv_lease_changed', onLease);
	});

	async function syncAllGuides() {
		const results = await Promise.allSettled(data.tuners.map((t) => syncLivetvGuide(t.id)));
		const failed = results.filter((r) => r.status === 'rejected');
		if (failed.length === results.length) throw (failed[0] as PromiseRejectedResult).reason;
		const started = results.length - failed.length;
		const tail = failed.length ? `, ${failed.length} could not start` : '';
		return `Guide sync started on ${started} tuner${started === 1 ? '' : 's'}${tail}.`;
	}
</script>

<GroupPage id="livetv">
	<SectionCard {...section('tuners')}>
		<TunerList tuners={data.tuners} />
		<AddTuner />
	</SectionCard>
	<ConfigSection id="livetvGuide" config={data.config}>
		{#snippet after()}
			{#if data.tuners.length}
				<ActionRow
					label="Sync guide now"
					help="Fetches the latest programme listings from every tuner."
					button="Sync now"
					run={syncAllGuides}
				/>
			{/if}
		{/snippet}
	</ConfigSection>
	<ConfigSection id="livetvBuffer" config={data.config} />
	<ConfigSection id="livetvAds" config={data.config} />
	<ConfigSection id="livetvWeb" config={data.config} />
	<IptvSources providers={data.providers} />
	<ConfigSection id="iptv" config={data.config}>
		{#snippet after()}
			<IptvExtras settings={data.iptvSettings} />
		{/snippet}
	</ConfigSection>
	{#if data.providers.length}
		<SectionCard {...section('iptvReview')}>
			<SettingRow label="Review streams" help="Managers can open this from IPTV channels too.">
				<a class="btn btn-quiet btn-sm" href={link('/livetv/iptv/review')}>Open</a>
			</SettingRow>
		</SectionCard>
	{/if}
</GroupPage>
