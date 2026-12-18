<script lang="ts">
	import * as api from '#lib/api/index.js';
	import type { PlaybackSubtitleTrack, SubtitleSearchResult } from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';

	interface Props {
		mediaType: 'movie' | 'episode';
		mediaId: string;
		sessionId: string;
		onDownloaded: (track: PlaybackSubtitleTrack) => void;
	}

	let { mediaType, mediaId, sessionId, onDownloaded }: Props = $props();

	let languages = $state('eng');
	let forcedOnly = $state(false);
	let searching = $state(false);
	let results = $state<SubtitleSearchResult[] | null>(null);
	let fetching = $state<string | null>(null);

	const sorted = $derived(
		[...(results ?? [])].sort((a, b) => (b.download_count ?? 0) - (a.download_count ?? 0))
	);

	function languageName(code: string): string {
		try {
			return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
		} catch {
			return code;
		}
	}

	async function search(e: SubmitEvent) {
		e.preventDefault();
		const langs = languages
			.split(',')
			.map((l) => l.trim())
			.filter(Boolean);
		if (!langs.length) return;
		searching = true;
		try {
			const body = { languages: langs, forced_only: forcedOnly };
			results =
				mediaType === 'movie'
					? await api.searchMovieSubtitles(mediaId, body)
					: await api.searchEpisodeSubtitles(mediaId, body);
		} catch (err) {
			toasts.error('Subtitle search failed', err);
		} finally {
			searching = false;
		}
	}

	async function download(r: SubtitleSearchResult) {
		fetching = r.provider + r.id;
		try {
			const track = await api.downloadSubtitleToSession(sessionId, {
				provider: r.provider,
				subtitle_id: r.id,
				language: r.language,
				is_forced: r.is_forced,
				is_hearing_impaired: r.is_hearing_impaired
			});
			toasts.show('Subtitles added');
			onDownloaded(track);
		} catch (err) {
			toasts.error('Could not download those subtitles', err);
		} finally {
			fetching = null;
		}
	}
</script>

<form class="search" onsubmit={search}>
	<label class="field">
		<span>Languages</span>
		<input
			class="input"
			bind:value={languages}
			placeholder="eng, spa"
			aria-describedby="sub-lang-help"
		/>
	</label>
	<p id="sub-lang-help" class="help">Three-letter codes, separated by commas.</p>
	<label class="check"><input type="checkbox" bind:checked={forcedOnly} /> Forced only</label>
	<button class="btn btn-quiet btn-sm" disabled={searching}>
		{searching ? 'Searching' : 'Search'}
	</button>
</form>

{#if results}
	{#if sorted.length === 0}
		<p class="help">No subtitles found.</p>
	{:else}
		<ul class="results">
			{#each sorted as r (r.provider + r.id)}
				<li>
					<div class="info">
						<span class="name">{languageName(r.language)}</span>
						<span class="detail">
							{[
								r.format.toUpperCase(),
								r.is_forced && 'Forced',
								r.is_hearing_impaired && 'SDH',
								r.provider,
								r.download_count ? `${r.download_count.toLocaleString()} downloads` : null
							]
								.filter(Boolean)
								.join(' · ')}
						</span>
					</div>
					<button
						class="btn btn-quiet btn-sm"
						disabled={fetching !== null}
						onclick={() => download(r)}
					>
						{fetching === r.provider + r.id ? 'Adding' : 'Add'}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
{/if}

<style>
	.search {
		display: grid;
		gap: 8px;
		padding: 4px 24px 12px;
	}
	.field {
		display: grid;
		gap: 4px;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.help {
		font-size: var(--fs-xs);
		color: var(--text-lo);
		padding: 0 24px;
	}
	.search .help {
		padding: 0;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		font-size: var(--fs-sm);
	}
	.search .btn {
		justify-self: start;
	}
	.results {
		list-style: none;
		margin: 0;
		padding: 0 12px 12px;
	}
	.results li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 12px;
		border-radius: var(--r2);
	}
	.results li:hover {
		background: color-mix(in srgb, var(--text-hi) 6%, transparent);
	}
	.info {
		flex: 1;
		min-width: 0;
		display: grid;
	}
	.name {
		font-weight: 500;
	}
	.detail {
		font-size: var(--fs-xs);
		color: var(--text-lo);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
