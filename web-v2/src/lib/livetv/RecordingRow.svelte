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

<article class="row" class:failed={rec.status === 'failed'}>
	<div class="thumb">
		<Art src={rec.image} alt="" ratio="16 / 9" seed={rec.title} />
		{#if live}<span class="rec">Rec</span>{/if}
		{#if live}<span class="bar"><span style:width="{progress(rec, now)}%"></span></span>{/if}
	</div>
	<div class="body">
		<h3>{rec.title}</h3>
		<p class="meta">
			{joinMeta(
				rec.subtitle,
				rec.channel,
				`${dayLabel(rec.start, now)} ${timeRange(rec.start, rec.end)}`
			)}
		</p>
		{#if detail}<p class="detail">{detail}</p>{/if}
	</div>
	<div class="actions">
		{#if rec.playable}
			<a
				class="btn btn-sm"
				class:btn-primary={live}
				class:btn-quiet={!live}
				href={playRecordingHref(rec.source, rec.id)}
			>
				<Play size={16} fill="currentColor" />
				{live ? 'Watch from start' : 'Play'}
			</a>
		{/if}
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
		width: clamp(110px, 18vw, 200px);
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
	@media (max-width: 640px) {
		.row {
			flex-wrap: wrap;
		}
		.thumb {
			width: 100%;
		}
		.actions {
			width: 100%;
			justify-content: flex-end;
		}
	}
</style>
