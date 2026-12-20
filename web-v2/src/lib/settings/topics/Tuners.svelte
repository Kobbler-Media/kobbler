<script lang="ts">
	import { ActionRow } from '@koblibs/ui';
	import { syncLivetvGuide } from '#lib/api/livetv.js';
	import type { LivetvTuner } from '#lib/api/types.js';
	import AddTuner from '../livetv/AddTuner.svelte';
	import { followLivetv } from '../livetv/live.js';
	import TunerList from '../livetv/TunerList.svelte';
	import TopicPage from '../TopicPage.svelte';

	let { tuners }: { tuners: LivetvTuner[] } = $props();
	followLivetv();

	async function syncAll() {
		const results = await Promise.allSettled(tuners.map((t) => syncLivetvGuide(t.id)));
		const failed = results.filter((r) => r.status === 'rejected');
		if (failed.length === results.length) throw (failed[0] as PromiseRejectedResult).reason;
		const started = results.length - failed.length;
		const tail = failed.length ? `, ${failed.length} could not start` : '';
		return `Guide sync started on ${started} tuner${started === 1 ? '' : 's'}${tail}.`;
	}
</script>

<TopicPage id="tuners">
	<TunerList {tuners} />
	<AddTuner />
	{#if tuners.length}
		<ActionRow
			label="Sync guide now"
			help="Fetches the latest programme listings from every tuner."
			button="Sync now"
			run={syncAll}
		/>
	{/if}
</TopicPage>
