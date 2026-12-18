<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onDestroy, onMount } from 'svelte';
	import * as api from '#lib/api/index.js';
	import type { LivetvOnNowItem } from '#lib/api/types.js';
	import Rail from '#lib/ui/Rail.svelte';
	import LiveTabs from '#lib/livetv/LiveTabs.svelte';
	import OnNowCard from '#lib/livetv/OnNowCard.svelte';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { toasts } from '@koblibs/ui';
	import { link } from '#lib/shell/link.js';
	import { clock } from '#lib/livetv/guide.js';

	let { data } = $props();
	let busy = $state<string | null>(null);
	let dismissed = $state(false);
	const groups = $derived(data.onNow.groups.filter((g) => g.items.length));
	const notice = $derived(dismissed ? null : data.onNow.tuner_notice);

	const refresh = () => void invalidateAll();
	onMount(() => {
		onDebounced('livetv_guide_synced', refresh);
		onDebounced('livetv_recording_updated', refresh);
	});
	onDestroy(() => {
		off('livetv_guide_synced', refresh);
		off('livetv_recording_updated', refresh);
	});

	async function record(guideId: string, title: string) {
		busy = guideId;
		try {
			await api.createLivetvRecording({ guide_id: guideId });
			toasts.show(`Recording ${title}`);
			refresh();
		} catch (e) {
			toasts.error('Could not schedule that recording', e);
		} finally {
			busy = null;
		}
	}
	const onrecord = (i: LivetvOnNowItem) => record(i.guide.id, i.guide.title);
</script>

<svelte:head><title>On now · Live TV · kobbler</title></svelte:head>

<div class="page">
	<div class="page-head"><h1>Live TV</h1></div>
	<LiveTabs current="on-now" tuner />
	{#if notice}
		<div class="notice" role="status">
			<p><strong>{notice.guide.title}</strong> can't be recorded: {notice.reason}</p>
			<div class="acts">
				{#if notice.alternative}
					<button
						class="btn btn-primary btn-sm"
						disabled={busy === notice.alternative.id}
						onclick={() =>
							notice.alternative && record(notice.alternative.id, notice.alternative.title)}
					>
						Record the {clock(notice.alternative.start_time)} airing instead
					</button>
				{/if}
				<button class="btn btn-quiet btn-sm" onclick={() => (dismissed = true)}>Dismiss</button>
			</div>
		</div>
	{/if}
	{#if groups.length === 0}
		<div class="empty">
			<h2>Nothing to suggest yet</h2>
			<p>
				Suggestions come from what you watch on the antenna. Watch a few programmes and this fills
				in, or browse the <a href={link('/livetv')}>guide</a>.
			</p>
		</div>
	{/if}
</div>

<div class="rails">
	{#each groups as g (g.key + g.title)}
		<Rail title={g.title}>
			{#snippet extra()}{#if g.subtitle}<span class="muted sub">{g.subtitle}</span>{/if}{/snippet}
			{#each g.items as item (item.guide.id)}
				<OnNowCard {item} busy={busy === item.guide.id} {onrecord} />
			{/each}
		</Rail>
	{/each}
</div>

<style>
	.page {
		padding-bottom: 0;
	}
	.rails {
		--gutter: clamp(16px, 3vw, 40px);
		padding-bottom: 64px;
	}
	.notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		padding: 14px 18px;
		margin-bottom: 20px;
		border-radius: var(--r3);
		background: color-mix(in srgb, var(--warn) 14%, var(--elev1));
		border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
	}
	.acts {
		display: flex;
		gap: 8px;
	}
	.sub {
		font-size: var(--fs-sm);
	}
	.empty h2 {
		color: var(--text-hi);
		margin-bottom: 8px;
	}
	.empty a {
		color: var(--action);
	}
</style>
