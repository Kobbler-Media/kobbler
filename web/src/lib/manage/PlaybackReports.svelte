<script lang="ts">
	import { EmptyState } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import type { PlaybackReport } from '#lib/api/types.js';
	import Rows from './Rows.svelte';
	import Row from './Row.svelte';
	import { downloadJson } from './download.js';
	import {
		clientLabel,
		reportHeadline,
		reportsFilename,
		reportsJson,
		streamPath
	} from './health.js';
	import { entityHref } from './entity.js';
	import { ago } from './time.js';
	import { joinMeta } from '#lib/media/format.js';

	let { reports }: { reports: PlaybackReport[] } = $props();
	let open = $state<string | null>(null);
	const href = (r: PlaybackReport) => entityHref(r.media_type, r.media_id);
</script>

<div class="bar">
	<p class="muted">
		Apps report a failed playback on their own, with the stream URL, device and app build the server
		can't see.
	</p>
	<div class="acts">
		<button class="btn btn-quiet btn-sm" onclick={() => invalidateAll()}>Refresh</button>
		{#if reports.length}<button
				class="btn btn-quiet btn-sm"
				onclick={() => downloadJson(reportsFilename(reports), reportsJson(reports))}
			>
				Download all
			</button>{/if}
	</div>
</div>

{#if reports.length === 0}
	<EmptyState
		title="No playback problems"
		detail="When an app fails to play something, its report shows up here."
	/>
{:else}
	<Rows label="Playback reports">
		{#each reports as r (r.id)}
			{const path = $derived(streamPath(r.stream_url))}
			<Row
				title={reportHeadline(r.detail)}
				noArt
				sub={joinMeta(
					clientLabel(r.client_kind),
					r.device_label,
					r.app_version ? `v${r.app_version}` : null,
					path,
					ago(r.created_at)
				)}
				tone="bad"
			>
				{#if open === r.id}
					{const h = $derived(href(r))}
					{#if r.media_type}<p class="media">
							{r.media_type}
							{#if h}<a href={h}>Open</a>{:else}<span class="mono">{r.media_id}</span>{/if}
						</p>{/if}
					{#if r.stream_url}<p class="mono">{r.stream_url}</p>{/if}
					<pre>{r.detail}</pre>
				{/if}
				{#snippet actions()}
					<button
						class="btn btn-quiet btn-sm"
						aria-expanded={open === r.id}
						onclick={() => (open = open === r.id ? null : r.id)}
					>
						{open === r.id ? 'Hide' : 'Details'}
					</button>
				{/snippet}
			</Row>
		{/each}
	</Rows>
{/if}

<style>
	.bar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 16px;
		margin-bottom: 16px;
		flex-wrap: wrap;
	}
	.acts {
		display: flex;
		gap: 8px;
	}
	.bar .muted {
		max-width: 680px;
		font-size: var(--fs-sm);
	}
	.mono,
	pre {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		overflow-wrap: anywhere;
	}
	pre {
		margin: 8px 0 0;
		padding: 10px 12px;
		border-radius: var(--r2);
		background: var(--elev1);
		color: var(--text-hi);
		white-space: pre-wrap;
		max-height: 420px;
		overflow: auto;
	}
	.media {
		color: var(--text-md);
	}
	.media a {
		color: var(--action);
	}
</style>
