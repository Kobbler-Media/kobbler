<script lang="ts">
	import type { TracksResponse } from '#lib/api/types.js';
	import { joinMeta } from './format.js';

	let { tracks }: { tracks: TracksResponse | null } = $props();
	const inFile = $derived(tracks?.files.flatMap((f) => f.subtitle_tracks) ?? []);
	const external = $derived(tracks?.files.flatMap((f) => f.external_subtitles) ?? []);
</script>

{#if inFile.length + external.length === 0}
	<p class="muted small">No subtitles yet.</p>
{:else}
	<ul>
		{#each inFile as t (t.id)}
			<li>
				{t.language_name ?? t.language ?? 'Unknown'}
				<span class="muted small">
					{joinMeta(
						'In file',
						t.codec?.toUpperCase(),
						t.title,
						t.is_forced && 'forced',
						t.is_hearing_impaired && 'SDH'
					)}
				</span>
			</li>
		{/each}
		{#each external as t (t.id)}
			<li>
				{t.language_name ?? t.language ?? 'Unknown'}
				<span class="muted small">
					{joinMeta(
						t.format?.toUpperCase(),
						t.source,
						t.is_forced && 'forced',
						t.is_hearing_impaired && 'SDH',
						t.available ? null : 'missing'
					)}
				</span>
			</li>
		{/each}
	</ul>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
