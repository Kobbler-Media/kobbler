<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { ReadingData, ReadingStatus } from '#lib/api/types.js';
	import Stars from '#lib/ui/Stars.svelte';
	import { toasts } from '@koblibs/ui';
	import { formatMinutes, parseWhole, ratingPayload, READING_STATUSES } from './reading.js';
	import { roving } from './roving.js';

	let {
		bookId,
		reading,
		community,
		communityCount
	}: {
		bookId: string;
		reading: ReadingData | null;
		community: number | null;
		communityCount: number | null;
	} = $props();

	let busy = $state(false);

	let progressInput = $state('');
	let minutesInput = $state('');
	const progressValue = $derived(parseWhole(progressInput, 0, 100));
	const minutesValue = $derived(parseWhole(minutesInput, 1, 24 * 60));

	async function logTime(e: SubmitEvent) {
		e.preventDefault();
		if (minutesValue === null) return;
		busy = true;
		try {
			await api.logReadingTime(bookId, { minutes: minutesValue });
			toasts.show(`Logged ${minutesValue} minutes`);
			minutesInput = '';
			await invalidateAll();
		} catch (err) {
			toasts.error('Could not log reading time', err);
		} finally {
			busy = false;
		}
	}

	async function save(
		patch: { status?: string; rating?: number; progress_percent?: number },
		done?: string
	) {
		busy = true;
		try {
			await api.updateReadingData(bookId, patch);
			if (done) toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not save that', e);
		} finally {
			busy = false;
		}
	}

	function setStatus(s: Exclude<ReadingStatus, null>) {
		const clear = reading?.status === s;
		void save({ status: clear ? '' : s });
	}

	const pct = $derived(Math.round(reading?.progress_percent ?? 0));
	const page = $derived(
		reading?.page_count && pct ? Math.max(1, Math.round((reading.page_count * pct) / 100)) : null
	);
</script>

<div class="reading">
	<Stars
		community={reading?.community_rating ?? community}
		scale={5}
		count={reading?.community_rating_count ?? communityCount}
		mine={reading?.rating}
		onrate={(n) => save({ rating: ratingPayload(n) })}
	/>
	<div class="status">
		<span class="lbl" id="reading-status">Your reading</span>
		<div
			class="seg-bar"
			role="radiogroup"
			aria-labelledby="reading-status"
			{@attach roving({ selector: 'button', orientation: 'horizontal' })}
		>
			{#each READING_STATUSES as s (s.id)}
				<button
					role="radio"
					aria-checked={reading?.status === s.id}
					aria-current={reading?.status === s.id ? 'true' : undefined}
					disabled={busy}
					title={reading?.status === s.id ? 'Select again to clear' : undefined}
					onclick={() => setStatus(s.id)}
				>
					{s.label}
				</button>
			{/each}
		</div>
	</div>
	<div class="forms">
		<form
			onsubmit={(e) => {
				e.preventDefault();
				if (progressValue !== null)
					void save({ progress_percent: progressValue }, 'Progress saved').then(
						() => (progressInput = '')
					);
			}}
		>
			<label>
				<span class="lbl">Progress</span><input
					class="input"
					inputmode="numeric"
					placeholder={`${pct}%`}
					bind:value={progressInput}
					aria-label="Progress in percent"
				/>
			</label>
			<button class="btn btn-quiet btn-sm" type="submit" disabled={busy || progressValue === null}>
				Set
			</button>
		</form>
		<form onsubmit={logTime}>
			<label>
				<span class="lbl">Time read</span><input
					class="input"
					inputmode="numeric"
					placeholder="Minutes"
					bind:value={minutesInput}
					aria-label="Minutes read"
				/>
			</label>
			<button class="btn btn-quiet btn-sm" type="submit" disabled={busy || minutesValue === null}>
				Log
			</button>
		</form>
	</div>
	{#if pct > 0 || reading?.spent_reading_minutes}
		<div class="progress">
			{#if pct > 0}
				<div
					class="track"
					role="progressbar"
					aria-valuenow={pct}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-label="Reading progress"
				>
					<span style:width="{pct}%"></span>
				</div>
			{/if}
			<span class="muted">
				{[
					pct > 0 ? `${pct}%${page ? `, page ${page} of ${reading?.page_count}` : ''}` : '',
					formatMinutes(reading?.spent_reading_minutes)
				]
					.filter(Boolean)
					.join(' · ')}
			</span>
		</div>
	{/if}
</div>

<style>
	.reading {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.status {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.lbl {
		color: var(--text-lo);
		min-width: 110px;
	}
	.seg-bar > button {
		padding: 0 14px;
		font-size: var(--fs-sm);
	}
	.seg-bar > button[aria-checked='true'] {
		background: var(--action);
		color: var(--on-action);
	}
	.forms {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
	}
	form {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	form label {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	form .lbl {
		min-width: 0;
	}
	form .input {
		width: 96px;
		min-height: var(--hit);
	}
	.progress {
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-width: 420px;
	}
	.track {
		height: 6px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
	}
	.track span {
		display: block;
		height: 100%;
		background: var(--action);
	}
</style>
