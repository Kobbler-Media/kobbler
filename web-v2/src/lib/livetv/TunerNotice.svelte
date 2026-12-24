<script lang="ts">
	import { toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { LivetvClashNotice } from '#lib/api/types.js';
	import { clock } from './guide.js';

	/** A recording that has no free tuner, and the later airing that would do instead. */
	let { notice, onchanged }: { notice: LivetvClashNotice; onchanged: () => void } = $props();
	let dismissed = $state<string | null>(null);
	let busy = $state(false);
	const later = $derived(notice.alternative);

	async function recordLater() {
		if (!later) return;
		busy = true;
		try {
			await api.createLivetvRecording({ guide_id: later.id });
			toasts.show(`Recording ${later.title}`);
			onchanged();
		} catch (e) {
			toasts.error('Could not schedule that recording', e);
		} finally {
			busy = false;
		}
	}
</script>

{#if dismissed !== notice.guide.id}
	<div class="notice" role="status">
		<p><strong>{notice.guide.title}</strong> can't be recorded: {notice.reason}</p>
		<div class="acts">
			{#if later}
				<button class="btn btn-primary btn-sm" disabled={busy} onclick={recordLater}>
					Record the {clock(later.start_time)} airing instead
				</button>
			{/if}
			<button class="btn btn-quiet btn-sm" onclick={() => (dismissed = notice.guide.id)}>
				Dismiss
			</button>
		</div>
	</div>
{/if}

<style>
	.notice {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px 12px;
		flex-wrap: wrap;
		padding: 10px 16px;
		margin: 0 var(--gutter) 10px;
		border-radius: var(--r3);
		background: color-mix(in srgb, var(--warn) 14%, var(--elev1));
		border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
