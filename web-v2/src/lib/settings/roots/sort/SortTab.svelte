<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { EmptyState, errorText } from '@koblibs/ui';
	import { onDestroy } from 'svelte';
	import { getMediaRootInbox } from '#lib/api/media-roots.js';
	import type { JobEvent, MediaRoot } from '#lib/api/types.js';
	import { link } from '#lib/shell/link.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { isBookType } from '../detail/labels.js';
	import AudioInbox from './AudioInbox.svelte';
	import FileBrowser from './FileBrowser.svelte';
	import { markDuplicates, toRow, type SortRow } from './inbox.js';

	let { root, onchanged }: { root: MediaRoot; onchanged: (remaining: number) => void } = $props();

	let rows = $state.raw<SortRow[] | null>(null);
	let loadError = $state('');

	async function load() {
		try {
			const r = await getMediaRootInbox(root.id);
			rows = markDuplicates(
				r.items.map((i) => toRow(i, root.path, root.media_type)),
				root.media_type
			);
			loadError = '';
			onchanged(r.total);
		} catch (e) {
			loadError = errorText(e, 'Could not load the files.');
		}
	}

	const rootId = $derived(root.id);
	$effect(() => {
		void rootId;
		void load();
	});

	const onJob = onDebounced(
		'job',
		(e: JobEvent) => {
			if (e.status === 'completed' || e.status === 'failed') void load();
		},
		800
	);
	onDestroy(() => off('job', onJob));

	const changed = async () => void (await Promise.all([load(), invalidateAll()]));
</script>

{#if loadError}
	<p class="err" role="alert">Could not load the files: {loadError}</p>
{:else if rows === null}
	<p class="muted">Loading…</p>
{:else}
	{#if isBookType(root.media_type)}
		<p class="muted sent">
			Books sent in by upload, the Calibre plugin or downloads wait in <a
				href={link('/manage/sort/sent-in')}
			>
				Sent in
			</a>.
		</p>
	{/if}
	{#if !rows.length}
		<EmptyState title="All sorted" detail="New files land here after the next scan." />
	{:else if root.media_type === 'audiobook'}
		<AudioInbox {root} {rows} onchanged={() => void changed()} />
	{:else}
		{#key root.id}<FileBrowser {root} {rows} onchanged={changed} />{/key}
	{/if}
{/if}

<style>
	.err {
		color: var(--err);
	}
	.sent {
		margin: 0;
	}
	.sent a {
		color: var(--action);
		font-weight: 600;
	}
</style>
