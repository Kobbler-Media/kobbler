<script lang="ts">
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { LivetvAdBreak } from '#lib/api/types.js';
	import { breakProblem, formatPosition, parsePosition } from './recordings.js';

	let {
		recordingId,
		title,
		length,
		onClose,
		onchanged
	}: {
		recordingId: string;
		title: string;
		length: number | null;
		onClose: () => void;
		onchanged: () => void;
	} = $props();

	let breaks = $state<LivetvAdBreak[] | null>(null);
	let loadError = $state('');
	let drafts = $state<Record<string, { start: string; end: string }>>({});
	let busy = $state('');
	let problems = $state<Record<string, string>>({});

	async function load() {
		try {
			breaks = (await api.getLivetvAdBreaks(recordingId)).items;
			drafts = Object.fromEntries(
				breaks.map((b) => [
					b.id,
					{ start: formatPosition(b.start_seconds), end: formatPosition(b.end_seconds) }
				])
			);
			loadError = '';
		} catch (e) {
			loadError = errorText(e, 'Could not load the ad breaks.');
		}
	}
	void load();

	const METHOD: Record<string, string> = {
		fingerprint: 'Known ads',
		black_silence: 'Black frames and silence',
		logo: 'Channel logo',
		manual: 'Corrected by you'
	};

	async function save(b: LivetvAdBreak) {
		const d = drafts[b.id];
		const s = parsePosition(d.start);
		const e = parsePosition(d.end);
		const problem = breakProblem(s, e, length);
		problems = { ...problems, [b.id]: problem ?? '' };
		if (problem || s == null || e == null) return;
		busy = b.id;
		try {
			await api.updateLivetvAdBreak(recordingId, b.id, { start_seconds: s, end_seconds: e });
			toasts.show('Ad break saved');
			await load();
			onchanged();
		} catch (err) {
			toasts.error('Could not save that ad break', err);
		} finally {
			busy = '';
		}
	}

	async function remove(b: LivetvAdBreak) {
		busy = b.id;
		try {
			await api.deleteLivetvAdBreak(recordingId, b.id);
			toasts.show('Ad break removed');
			await load();
			onchanged();
		} catch (err) {
			toasts.error('Could not remove that ad break', err);
		} finally {
			busy = '';
		}
	}
</script>

<Modal title="Ad breaks in {title}" {onClose} width="600px">
	<p class="muted intro">
		Correcting a boundary teaches the detector the ad, so later airings of it are marked right.
	</p>
	{#if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if breaks && breaks.length === 0}
		<p class="muted">No ad breaks are marked on this recording.</p>
	{:else if breaks}
		<ul>
			{#each breaks as b, i (b.id)}
				<li>
					<div class="head">
						<strong>Break {i + 1}</strong>
						<span class="muted">
							{b.corrected_at ? 'Corrected by you' : (METHOD[b.method] ?? b.method)}{b.ads_total
								? ` · ${b.ads_known ?? 0} of ${b.ads_total} ads known`
								: ''}
						</span>
					</div>
					<div class="edit">
						<label>
							<span>From</span><input
								class="input"
								inputmode="numeric"
								bind:value={drafts[b.id].start}
								aria-label="Break {i + 1} start"
							/>
						</label>
						<label>
							<span>To</span><input
								class="input"
								inputmode="numeric"
								bind:value={drafts[b.id].end}
								aria-label="Break {i + 1} end"
							/>
						</label>
						<button class="btn btn-quiet btn-sm" disabled={busy === b.id} onclick={() => save(b)}>
							Save
						</button>
						<button
							class="btn btn-quiet btn-sm danger"
							disabled={busy === b.id}
							onclick={() => remove(b)}
						>
							Not an ad break
						</button>
					</div>
					{#if problems[b.id]}<p class="err" role="alert">{problems[b.id]}</p>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</Modal>

<style>
	.intro {
		margin-bottom: 14px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	li {
		padding: 12px 14px;
		border-radius: var(--r2);
		background: var(--elev2);
	}
	.head {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		align-items: baseline;
		margin-bottom: 8px;
	}
	.edit {
		display: flex;
		gap: 8px;
		align-items: flex-end;
		flex-wrap: wrap;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		width: 110px;
	}
	label span {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.danger {
		color: var(--err);
	}
	.err {
		color: var(--err);
		margin-top: 6px;
	}
</style>
