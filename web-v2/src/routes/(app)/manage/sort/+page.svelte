<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ManageHeader from '#lib/manage/ManageHeader.svelte';
	import { typeLabel } from '#lib/settings/roots/roots.js';
	import { link, route } from '#lib/shell/link.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';

	let { data } = $props();
	const total = $derived(data.folders.reduce((n, f) => n + f.count, data.sentIn));

	const refresh = () => void invalidateAll();
	const onJob = onDebounced('job', refresh, 800, 5000);
	const onIngest = onDebounced('ingest_queue', refresh, 800, 5000);
	onDestroy(() => {
		off('job', onJob);
		off('ingest_queue', onIngest);
	});
</script>

<svelte:head><title>To sort · kobbler</title></svelte:head>

<div class="page">
	<ManageHeader title="To sort" />

	<p class="muted lead">
		{total
			? 'New files the scans could not place, and books sent in, wait here until someone says what they are.'
			: 'Everything is sorted. New files land here after the next scan.'}
	</p>
	<ul class="folders">
		<li>
			<a href={link('/manage/sort/sent-in')}>
				<span class="text">
					<strong>Sent in</strong>
					<span class="muted small">
						Uploads, the Calibre plugin, downloads and full-cast renders
					</span>
				</span>
				<span class="count" class:none={!data.sentIn}>
					{data.sentIn ? `${data.sentIn} to sort` : 'All sorted'}
				</span>
				<ChevronRight size={18} aria-hidden="true" />
			</a>
		</li>
		{#each data.folders as f (f.root.id)}
			<li>
				<a href={route('/manage/sort/[id]', { id: f.root.id })} class:off={!f.root.enabled}>
					<span class="text">
						<strong>{f.root.name || f.root.path}</strong>
						<span class="muted small">
							{typeLabel(f.root.media_type)}{f.root.is_default ? ' · Default' : ''}
						</span>
					</span>
					<span class="count" class:none={!f.count}>
						{f.count ? `${f.count} to sort` : 'All sorted'}
					</span>
					<ChevronRight size={18} aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
	{#if !data.folders.length}
		<p class="muted note">
			No media folders yet, so only books sent in show here. An admin adds the folders Kobbler scans
			in Settings.
		</p>
	{/if}
</div>

<style>
	.lead {
		margin: 0 0 16px;
	}
	.note {
		max-width: 720px;
		margin: 12px 0 0;
	}
	.folders {
		list-style: none;
		margin: 0;
		padding: 4px;
		max-width: 720px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	a {
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 60px;
		padding: 8px 14px;
		border-radius: var(--r2);
		color: inherit;
	}
	a:hover {
		background: var(--elev2);
	}
	a.off {
		opacity: 0.6;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		overflow-wrap: anywhere;
	}
	.count {
		flex: none;
		padding: 2px 10px;
		border-radius: var(--pill);
		font-size: var(--fs-xs);
		font-weight: 600;
		background: color-mix(in srgb, var(--err) 18%, transparent);
		color: var(--err);
	}
	.count.none {
		background: none;
		color: var(--text-lo);
	}
	a :global(svg) {
		flex: none;
		color: var(--text-lo);
	}
</style>
