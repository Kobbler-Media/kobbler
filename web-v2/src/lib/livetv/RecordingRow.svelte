<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Art from '#lib/ui/Art.svelte';
	import { Menu } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { dayLabel, minutesLabel, progress, timeRange } from './guide.js';
	import { playRecordingHref } from './links.js';
	import type { RecRow } from './recordings.js';

	let {
		rec,
		now,
		onremove,
		onadbreaks
	}: { rec: RecRow; now: number; onremove: (r: RecRow) => void; onadbreaks?: (r: RecRow) => void } =
		$props();

	let menuOpen = $state(false);
	const live = $derived(rec.status === 'recording');
	const detail = $derived(
		rec.status === 'failed'
			? (rec.error ?? 'The recording failed.')
			: rec.status === 'scheduled'
				? null
				: live
					? rec.playable
						? 'Recording now, watch from the start'
						: 'Recording now, playable from the start shortly'
					: joinMeta(
							rec.durationS ? minutesLabel(rec.durationS / 60) : null,
							rec.adBreaks == null
								? null
								: rec.adBreaks
									? `${rec.adBreaks} ad break${rec.adBreaks === 1 ? '' : 's'} marked`
									: 'No ads found',
							formatBytes(rec.sizeBytes)
						)
	);
	// Stopping or cancelling withdraws a want; deleting a capture is the library's loss.
	const removable = $derived(
		(live && rec.source === 'tuner') || rec.status === 'scheduled' || auth.isAdmin
	);
	const adBreaksEditable = $derived(
		!!onadbreaks && rec.source === 'tuner' && rec.status === 'completed'
	);
	const manageable = $derived(auth.canManage && (removable || adBreaksEditable));
</script>

<article class={['row', { failed: rec.status === 'failed' }]}>
	<svelte:element
		this={rec.playable ? 'a' : 'div'}
		class="thumb"
		href={rec.playable ? playRecordingHref(rec.source, rec.id) : undefined}
		aria-label={rec.playable ? `Play ${rec.title}` : undefined}
	>
		<Art src={rec.image} alt="" ratio="16 / 9" seed={rec.title} />
		{#if rec.playable}<span class="play"><Play size={18} fill="currentColor" /></span>{/if}
		{#if live}<span class="rec">Rec</span>{/if}
		{#if live}<span class="bar"><span style:width="{progress(rec, now)}%"></span></span>{/if}
	</svelte:element>
	<div class="body">
		<h3>{rec.title}</h3>
		<p class="meta">
			{joinMeta(
				rec.subtitle,
				rec.channel,
				live
					? `${dayLabel(rec.start, now)} ${timeRange(rec.start, rec.end)}`
					: timeRange(rec.start, rec.end)
			)}
		</p>
		{#if detail}<p class="detail" title={rec.error}>{detail}</p>{/if}
	</div>
	<div class="actions">
		{#if manageable}
			<div class="more">
				<button
					class="icon-btn"
					aria-label="More for {rec.title}"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onclick={() => (menuOpen = !menuOpen)}
				>
					<Ellipsis size={20} />
				</button>
				<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="Recording actions">
					{#if adBreaksEditable}
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								onadbreaks?.(rec);
							}}
						>
							Ad breaks…
						</button>
						{#if removable}<hr />{/if}
					{/if}
					{#if removable}<button
							role="menuitem"
							class="danger"
							onclick={() => {
								menuOpen = false;
								onremove(rec);
							}}
						>
							{live && rec.source === 'tuner'
								? 'Stop recording…'
								: rec.status === 'scheduled'
									? 'Cancel recording…'
									: 'Delete recording…'}
						</button>{/if}
				</Menu>
			</div>
		{/if}
	</div>
</article>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 10px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	.thumb {
		position: relative;
		width: clamp(110px, 14vw, 168px);
		flex: none;
		border-radius: var(--r2);
		overflow: hidden;
	}
	.rec {
		position: absolute;
		top: 8px;
		left: 8px;
		padding: 2px 8px;
		border-radius: var(--pill);
		background: var(--err);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 4px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--err);
	}
	.body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	h3 {
		font-size: var(--fs-md);
	}
	.meta,
	.detail {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.detail {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.play {
		position: absolute;
		left: 8px;
		bottom: 8px;
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		padding-left: 2px;
		border-radius: 50%;
		background: rgba(12, 10, 8, 0.66);
		color: var(--cover-text);
	}
	a.thumb:hover .play {
		background: var(--action);
		color: var(--on-action);
	}
	.failed .detail {
		color: var(--err);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: none;
	}
	.more {
		position: relative;
	}
	@media (max-width: 699px) {
		.row {
			gap: 12px;
			padding: 6px 4px 6px 6px;
		}
		.thumb {
			width: 112px;
		}
	}
</style>
