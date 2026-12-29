<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { toasts, type FieldDef } from '@koblibs/ui';
	import {
		updateJobConcurrency,
		type JobConcurrencyItem,
		type JobConcurrencyResponse
	} from '#lib/api/ops.js';
	import { TOPIC_DATA } from '../config.svelte.js';
	import SettingField from '../SettingField.svelte';
	import TopicPage from '../TopicPage.svelte';
	import { atDefault, jobHelp } from './jobs.js';

	let { data }: { data: JobConcurrencyResponse } = $props();

	const field = (j: JobConcurrencyItem): FieldDef => ({
		key: j.job_type,
		label: j.name,
		help: jobHelp(j),
		kind: 'number',
		min: 1,
		max: 32,
		step: 1
	});

	async function save(j: JobConcurrencyItem, value: number | null) {
		await updateJobConcurrency(j.job_type, value);
		await invalidate(TOPIC_DATA);
	}

	const useDefault = (j: JobConcurrencyItem) =>
		save(j, null).catch((e: unknown) => toasts.error(`Could not change ${j.name}`, e));
</script>

<TopicPage id="jobs">
	{#if data.restart_required}<p class="restart">Changes apply after the server restarts.</p>{/if}
	{#each data.jobs as j (j.job_type)}
		<SettingField
			field={field(j)}
			raw={j.concurrency}
			save={(patch) => save(j, patch[j.job_type] as number)}
		>
			{#snippet after()}
				{#if !atDefault(j)}
					<button class="btn btn-quiet btn-sm" onclick={() => useDefault(j)}>Use default</button>
				{/if}
			{/snippet}
		</SettingField>
	{/each}
	<details>
		<summary>What each job does</summary>
		<dl>
			{#each data.jobs as j (j.job_type)}
				<dt>{j.name}</dt>
				<dd>{j.description} {j.resource_notes}</dd>
			{/each}
		</dl>
	</details>
</TopicPage>

<style>
	details {
		margin-top: 12px;
		border-top: 1px solid var(--line-soft);
		font-size: var(--fs-sm);
	}
	summary {
		padding: 14px 0;
		font-weight: 600;
		cursor: pointer;
	}
	dt {
		font-weight: 600;
	}
	dd {
		margin: 2px 0 14px;
		color: var(--text-lo);
	}
	.restart {
		margin-top: 8px;
		padding: 10px 12px;
		border-radius: var(--r2);
		background: color-mix(in srgb, var(--acc-wanted) 14%, transparent);
		font-size: var(--fs-sm);
	}
</style>
