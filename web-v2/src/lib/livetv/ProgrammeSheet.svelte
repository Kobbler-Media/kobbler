<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import Play from '@lucide/svelte/icons/play';
	import History from '@lucide/svelte/icons/history';
	import Bell from '@lucide/svelte/icons/bell';
	import Repeat from '@lucide/svelte/icons/repeat';
	import * as api from '#lib/api/index.js';
	import Art from '#lib/ui/Art.svelte';
	import RecordButton from './RecordButton.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { joinMeta } from '#lib/media/format.js';
	import {
		airState,
		canCatchUp,
		dayLabel,
		minutesLabel,
		progress,
		timeRange,
		type GuideChannel,
		type GuideProgramme
	} from './guide.js';
	import { watchChannelHref } from './links.js';

	let {
		programme: p,
		channel,
		now,
		onClose,
		onchanged
	}: {
		programme: GuideProgramme;
		channel: GuideChannel;
		now: number;
		onClose: () => void;
		onchanged: () => void;
	} = $props();

	const air = $derived(airState(p, now));
	const catchup = $derived(auth.canManage && canCatchUp(p, channel, now));
	let busy = $state(false);

	const facts = $derived(
		joinMeta(
			dayLabel(p.start, now),
			timeRange(p.start, p.end),
			minutesLabel((p.end - p.start) / 60_000),
			channel.name
		)
	);

	async function record() {
		busy = true;
		try {
			if (channel.source === 'tuner') {
				if (p.recording) {
					await api.deleteLivetvRecording(p.recording.id);
					toasts.show(`Cancelled the recording of ${p.title}`);
				} else {
					await api.createLivetvRecording({ guide_id: p.id });
					toasts.show(`Recording ${p.title}`);
				}
			} else {
				await api.recordFromEpg({ epg_id: p.id });
				toasts.show(`Recording ${p.title}`);
			}
			onchanged();
		} catch (e) {
			toasts.error(
				p.recording ? 'Could not cancel that recording' : 'Could not schedule that recording',
				e
			);
		} finally {
			busy = false;
		}
	}

	async function alert() {
		try {
			await api.createIptvWatch({ title_pattern: p.title, match_mode: 'contains' });
			toasts.show(`You'll see ${p.title} under Coming up when it airs`);
		} catch (e) {
			toasts.error('Could not set that alert', e);
		}
	}

	const ruleHref = $derived(
		p.seriesId
			? link('/livetv/recordings/rules', {
					series: p.seriesId,
					title: p.title,
					channel: channel.id
				})
			: null
	);
</script>

<Modal title={p.title} {onClose} width="560px">
	<div class="sheet">
		{#if p.image}
			<div class="art"><Art src={p.image} alt="" ratio="16 / 9" seed={p.title} /></div>
		{/if}
		<p class="facts">{facts}</p>
		{#if air === 'live'}
			<div class="bar" aria-label="{Math.round(progress(p, now))}% through">
				<span style:width="{progress(p, now)}%"></span>
			</div>
		{/if}
		{#if p.subtitle}<p class="sub">{p.subtitle}</p>{/if}
		{#if p.genres.length}<p class="muted">{p.genres.join(', ')}</p>{/if}
		<p class="syn">{p.synopsis ?? 'No description in the guide for this programme.'}</p>
	</div>
	{#snippet footer()}
		<div class="actions">
			{#if air === 'live'}
				<a class="btn btn-primary" href={watchChannelHref(channel.source, channel.id)}>
					<Play size={18} fill="currentColor" /> Watch live
				</a>
			{:else if catchup}
				<a class="btn btn-primary" href={watchChannelHref('iptv', channel.id, { catchup: p.id })}>
					<History size={18} /> Watch from the archive
				</a>
			{/if}
			{#if auth.canManage && air !== 'past'}
				<RecordButton recording={!!p.recording} {busy} onclick={record} />
			{/if}
			{#if channel.source === 'iptv' && air !== 'past'}
				<button class="btn btn-quiet" onclick={alert}><Bell size={18} /> Alert me</button>
			{/if}
			{#if auth.canManage && ruleHref && air !== 'past'}
				<a class="btn btn-quiet" href={ruleHref}><Repeat size={18} /> Record the series</a>
			{/if}
		</div>
	{/snippet}
</Modal>

<style>
	.sheet {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.art {
		border-radius: var(--r2);
		overflow: hidden;
	}
	.facts {
		color: var(--text-md);
		font-variant-numeric: tabular-nums;
	}
	.sub {
		font-weight: 600;
	}
	.syn {
		color: var(--text-md);
		line-height: 1.55;
	}
	.bar {
		height: 4px;
		border-radius: 2px;
		background: var(--progress-track);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: flex-end;
	}
</style>
