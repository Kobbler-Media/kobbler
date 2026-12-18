<script lang="ts">
	import { Modal, advanced, errorText } from '@koblibs/ui';
	import { getMediaRootFile } from '#lib/api/media-roots.js';
	import type { MediaRootFile } from '#lib/api/types.js';
	import { route } from '#lib/shell/link.js';
	import {
		externalIds,
		fileRows,
		readNotes,
		readRows,
		sidecarRows,
		type InfoRow
	} from './fileinfo.js';
	import { needsMatch } from './labels.js';
	import { pickFromCandidate, pickItem } from './match.js';
	import PickList from './PickList.svelte';

	let {
		fileId,
		onclose,
		onresolve
	}: { fileId: string; onclose: () => void; onresolve: (f: MediaRootFile) => void } = $props();

	let file = $state<MediaRootFile | null>(null);
	let error = $state('');

	$effect(() => {
		getMediaRootFile(fileId).then(
			(f) => (file = f),
			(e) => (error = errorText(e, 'Could not load the file.'))
		);
	});
</script>

{#snippet rows(list: InfoRow[])}
	<dl>
		{#each list as [k, v], i (i)}
			<div class="kv">
				<dt>{k}</dt>
				<dd>{v}</dd>
			</div>
		{/each}
	</dl>
{/snippet}

<Modal title={file?.file_name ?? 'File details'} onClose={onclose} width="640px" sheet>
	{#if error}
		<p class="err" role="alert">{error}</p>
	{:else if !file}
		<p class="muted">Loading…</p>
	{:else}
		{@const f = file}
		{@render rows(fileRows(f))}
		{#if f.entity_type === 'movie' && f.entity_id}
			<p><a class="lnk" href={route('/movies/[id]', { id: f.entity_id })}>Open the movie</a></p>
		{/if}
		{#if advanced.on && f.entity_id}
			<p class="muted small">Matched id <code>{f.entity_id}</code></p>
		{/if}

		{#if readRows(f).length || readNotes(f).length}
			<h4>Read from the file</h4>
			{@render rows(readRows(f))}
			{#each readNotes(f) as n (n)}<p class="note">{n}</p>{/each}
		{/if}

		{#if externalIds(f).length}
			<h4>Ids found next to the file</h4>
			{@render rows(externalIds(f))}
		{/if}

		{#if sidecarRows(f).length}
			<h4>Details file next to it</h4>
			{@render rows(sidecarRows(f))}
		{/if}

		{#if f.match_candidates?.length}
			<h4>Match suggestions</h4>
			<PickList items={f.match_candidates.map((c, i) => pickItem(pickFromCandidate(c, i)))} />
		{/if}

		{#if advanced.on}
			<details>
				<summary>Raw data</summary>
				<pre>{JSON.stringify(
						{
							interpretation: f.interpretation,
							sidecar_metadata: f.sidecar_metadata,
							match_candidates: f.match_candidates
						},
						null,
						2
					)}</pre>
			</details>
		{/if}
	{/if}
	{#snippet footer()}
		{#if file && needsMatch(file.match_status)}
			{@const f = file}
			<button type="button" class="btn btn-quiet" onclick={() => onresolve(f)}>Find a match</button>
		{/if}
		<button type="button" class="btn btn-primary" onclick={onclose}>Done</button>
	{/snippet}
</Modal>

<style>
	dl {
		margin: 0;
	}
	.kv {
		display: grid;
		grid-template-columns: minmax(100px, 30%) 1fr;
		gap: 12px;
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
	}
	.kv:first-child {
		border-top: 0;
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}
	h4 {
		margin: 20px 0 6px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
		font-weight: 650;
	}
	.note {
		color: var(--acc-wanted);
		font-size: var(--fs-sm);
		margin: 6px 0;
	}
	.lnk {
		color: var(--action);
		font-weight: 600;
		display: inline-flex;
		min-height: var(--hit);
		align-items: center;
	}
	.small {
		font-size: var(--fs-sm);
	}
	details {
		margin-top: 20px;
	}
	summary {
		min-height: var(--hit);
		display: flex;
		align-items: center;
		cursor: pointer;
		color: var(--text-md);
		font-weight: 600;
	}
	pre {
		font-size: var(--fs-xs);
		background: var(--elev2);
		padding: 12px;
		border-radius: var(--r2);
		overflow: auto;
		max-height: 320px;
	}
	.err {
		color: var(--err);
	}
</style>
