<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { updateJobConcurrency, type JobConcurrencyResponse } from '#lib/api/ops.js';
	import { advanced, SectionCard, SettingRow, toasts } from '@koblibs/ui';
	import {
		MAX_LIMIT,
		MIN_LIMIT,
		atDefault,
		groupJobs,
		limitHelp,
		parseLimit,
		queueLine
	} from './jobs.js';

	let { data }: { data: JobConcurrencyResponse } = $props();

	let edits = $state<Record<string, string>>({});
	let errors = $state<Record<string, string>>({});
	let saving = $state<string | null>(null);
	let changed = $state(false);

	function help(j: JobConcurrencyResponse['jobs'][number]): string {
		// Job descriptions from the API are written for developers (codec and hash names).
		return [
			advanced.on ? j.description : '',
			queueLine(j),
			limitHelp(j),
			advanced.on ? j.resource_notes : ''
		]
			.filter(Boolean)
			.join(' · ');
	}

	async function save(jobType: string, value: number | null, label: string) {
		saving = jobType;
		const said = value === null ? 'back to its default' : `set to ${value}`;
		try {
			await updateJobConcurrency(jobType, value);
			const { [jobType]: _, ...rest } = edits;
			edits = rest;
			errors = { ...errors, [jobType]: '' };
			changed = data.restart_required;
			await invalidateAll();
			toasts.show(
				data.restart_required
					? `${label} ${said}. Restart the server to apply it.`
					: `${label} ${said}`
			);
		} catch (e) {
			if (e instanceof ApiError && [400, 422].includes(e.status))
				errors = { ...errors, [jobType]: e.message };
			else toasts.error(`Could not save ${label}`, e);
		} finally {
			saving = null;
		}
	}

	function submit(jobType: string, label: string) {
		const r = parseLimit(edits[jobType] ?? '');
		if (!r.ok) {
			errors = { ...errors, [jobType]: r.error };
			return;
		}
		void save(jobType, r.value, label);
	}
</script>

<SectionCard {...section('jobs')}>
	{#if changed}<p class="restart" role="status">
			Saved limits take effect after the next server restart.
		</p>{:else if data.restart_required}<p class="restart">
			Changes apply after the server restarts.
		</p>{/if}
	{#each groupJobs(data.jobs) as g (g.group)}
		{#if advanced.on}<h3 class="sub">{g.group}</h3>{/if}
		{#each g.jobs as j (j.job_type)}
			{@const dirty = j.job_type in edits && edits[j.job_type] !== String(j.concurrency)}
			<SettingRow
				label={j.name}
				help={help(j)}
				field={j.job_type}
				error={errors[j.job_type]}
				forId="job-{j.job_type}"
			>
				<input
					id="job-{j.job_type}"
					class="input num"
					type="number"
					inputmode="numeric"
					min={MIN_LIMIT}
					max={MAX_LIMIT}
					step="1"
					value={edits[j.job_type] ?? String(j.concurrency)}
					disabled={saving === j.job_type}
					oninput={(e) => {
						edits = { ...edits, [j.job_type]: e.currentTarget.value };
						errors = { ...errors, [j.job_type]: '' };
					}}
					onkeydown={(e) => e.key === 'Enter' && dirty && submit(j.job_type, j.name)}
				/>
				{#if dirty}
					<button
						class="btn btn-primary btn-sm"
						disabled={saving === j.job_type}
						onclick={() => submit(j.job_type, j.name)}
					>
						{saving === j.job_type ? 'Saving…' : 'Save'}
					</button>
				{:else if !atDefault(j)}
					<button
						class="btn btn-quiet btn-sm"
						disabled={saving === j.job_type}
						onclick={() => save(j.job_type, null, j.name)}
					>
						Use default
					</button>
				{/if}
			</SettingRow>
		{/each}
	{/each}
</SectionCard>

<style>
	.sub {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		font-weight: 600;
		margin-top: 12px;
	}
	.num {
		width: 88px;
	}
	.restart {
		padding: 10px 12px;
		border-radius: var(--r2);
		background: color-mix(in srgb, var(--acc-wanted) 14%, transparent);
		font-size: var(--fs-sm);
	}
</style>
