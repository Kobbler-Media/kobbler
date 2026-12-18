<script lang="ts">
	import { ApiError } from '#lib/api/client.js';
	import { getTranscriptBacklog, startTranscriptRefresh } from '#lib/api/audiobooks.js';
	import { cancelJob } from '#lib/api/ops.js';
	import type { TranscriptBacklog } from '#lib/api/types.js';
	import { toasts, SettingRow } from '@koblibs/ui';
	import { backlogLine, refreshAction, refreshErrorText, refreshJobLine } from './transcripts.js';

	let { initial, mode }: { initial: TranscriptBacklog | null; mode: string } = $props();

	const POLL_MS = 10_000;

	let backlog = $derived(initial);
	let busy = $state(false);
	let error = $state('');

	const job = $derived(backlog?.refresh_job ?? null);
	const action = $derived(backlog ? refreshAction(backlog, mode) : null);

	async function reload() {
		backlog = await getTranscriptBacklog();
	}

	$effect(() => {
		if (!job) return;
		const timer = setInterval(() => {
			reload().catch(() => {});
		}, POLL_MS);
		return () => clearInterval(timer);
	});

	async function start() {
		busy = true;
		error = '';
		try {
			await startTranscriptRefresh();
			await reload();
			toasts.show('Transcript run started');
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) error = refreshErrorText(e.status, e.message);
			else toasts.error('Could not start the transcript run', e);
		} finally {
			busy = false;
		}
	}

	async function cancel() {
		if (!job) return;
		busy = true;
		error = '';
		try {
			const r = await cancelJob(job.id);
			if (!r.cancelled) error = r.message;
			await reload();
			if (r.cancelled) toasts.show('Transcript run cancelled');
		} catch (e) {
			toasts.error('Could not cancel the transcript run', e);
		} finally {
			busy = false;
		}
	}
</script>

{#if !backlog}
	<SettingRow
		label="Transcript backlog"
		help="Not available: the server could not count transcripts."
	/>
{:else}
	<SettingRow label="Outdated transcripts" help="Made with an older speech model or settings.">
		<span class="count">{backlogLine(backlog.outdated)}</span>
	</SettingRow>
	<SettingRow label="Not transcribed yet" help="Audiobooks with no transcript at all.">
		<span class="count">{backlogLine(backlog.missing)}</span>
	</SettingRow>
	{#if job}
		<SettingRow label="Transcript run" help={refreshJobLine(job)} {error}>
			<progress max="100" value={job.progress ?? 0} aria-label="Transcript run progress"></progress>
			<button class="btn btn-quiet btn-sm" disabled={busy} onclick={cancel}>
				{busy ? 'Working…' : 'Cancel'}
			</button>
		</SettingRow>
	{:else if action}
		<SettingRow label="Refresh transcripts" help={action.reason} {error}>
			<button class="btn btn-quiet btn-sm" disabled={busy || action.disabled} onclick={start}>
				{busy ? 'Starting…' : action.label}
			</button>
		</SettingRow>
	{/if}
{/if}

<style>
	.count {
		color: var(--text-md);
		font-size: var(--fs-sm);
		text-align: right;
	}
	progress {
		width: 120px;
		height: 6px;
		accent-color: var(--action);
	}
</style>
