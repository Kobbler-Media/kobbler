<script lang="ts">
	import {
		rerunSkipDetect,
		runIntegrityCheck,
		triggerEnrichmentBackfill
	} from '#lib/api/search.js';
	import { ActionRow, advanced, SettingRow } from '@koblibs/ui';
	import {
		BACKFILL_SCOPES,
		DETECT_SCOPES,
		backfillResult,
		scopeParam,
		scopeTarget,
		skipDetectResult,
		type BackfillScope,
		type DetectScope
	} from './status.js';

	let { detectOn }: { detectOn: boolean } = $props();

	let backfillScope = $state<BackfillScope>('all');
	let detectScope = $state<DetectScope>('all');

	const withJob = (line: string, jobId: string) => (advanced.on ? `${line} Job ${jobId}.` : line);

	async function backfill() {
		const r = await triggerEnrichmentBackfill({ mediaType: scopeParam(backfillScope) });
		return withJob(backfillResult(backfillScope), r.job_id);
	}

	async function detect(force: boolean) {
		return skipDetectResult(await rerunSkipDetect(force, scopeParam(detectScope)));
	}

	async function integrity() {
		const r = await runIntegrityCheck({ stampOnly: false });
		return withJob(
			'Integrity check queued. Its findings are listed with the job when it finishes.',
			r.job_id
		);
	}
</script>

<SettingRow
	label="Analyse which media"
	help="TV holds far more files than movies, so narrow it when you can."
	forId="an-backfill-scope"
>
	<select id="an-backfill-scope" class="select" bind:value={backfillScope}>
		{#each BACKFILL_SCOPES as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
	</select>
</SettingRow>
<ActionRow
	label="Analyse files now"
	help="Catches up files not analysed yet. Also runs by itself every 30 minutes."
	button="Analyse"
	run={backfill}
/>

{#if detectOn}
	<SettingRow
		label="Detect in which media"
		help="Used by both detection buttons below."
		forId="an-detect-scope"
	>
		<select id="an-detect-scope" class="select" bind:value={detectScope}>
			{#each DETECT_SCOPES as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
		</select>
	</SettingRow>
	<ActionRow
		label="Re-run intro and credits detection"
		help="Only items that changed since they were last detected. Safe any time."
		button="Re-run"
		run={() => detect(false)}
	/>
	<ActionRow
		label="Re-detect everything"
		help="Includes items already up to date. Only needed after detection itself changed."
		button="Re-detect"
		confirm={{
			title: 'Re-detect everything?',
			message: `Re-detect ${scopeTarget(detectScope)}, including items already up to date? This takes much longer than a normal re-run.`
		}}
		run={() => detect(true)}
	/>
{/if}

<ActionRow
	label="Check media integrity"
	help="Reads a little of every file to find broken or unfinished ones. Nothing is deleted."
	button="Check"
	run={integrity}
/>
