<script lang="ts">
	import { errorText, toasts } from '@koblibs/ui';
	import { onMount } from 'svelte';
	import * as api from '#lib/api/index.js';
	import type { PlaybackSubtitleTrack, SubtitleSearchResult } from '#lib/api/types.js';
	import SidePanel from './ui/SidePanel.svelte';
	import Switch from './ui/Switch.svelte';

	let {
		mediaType,
		mediaId,
		sessionId,
		onadded,
		onclose
	}: {
		mediaType: 'movie' | 'episode';
		mediaId: string;
		sessionId: string;
		onadded: (track: PlaybackSubtitleTrack) => void;
		onclose: () => void;
	} = $props();

	const REMEMBERED = 'kobbler-subtitle-language';
	const COMMON = ['eng', 'spa', 'fra', 'deu', 'ita', 'ara'];
	const names = new Intl.DisplayNames(['en'], { type: 'language' });

	let language = $state(localStorage.getItem(REMEMBERED) ?? 'eng');
	let forced = $state(false);
	let results = $state.raw<SubtitleSearchResult[] | null>(null);
	let failed = $state<string | null>(null);
	let adding = $state<string | null>(null);
	let turn = 0;
	const offered = $derived(COMMON.includes(language) ? COMMON : [...COMMON, language]);

	function nameOf(code: string): string {
		try {
			return names.of(code) ?? code;
		} catch {
			return code;
		}
	}
	const titleOf = (r: SubtitleSearchResult) =>
		[nameOf(r.language), r.is_hearing_impaired && 'sound described', r.is_forced && 'forced']
			.filter(Boolean)
			.join(', ');

	async function search() {
		const mine = ++turn;
		results = null;
		failed = null;
		const body = { languages: [language], forced_only: forced };
		try {
			const found = await (mediaType === 'movie'
				? api.searchMovieSubtitles(mediaId, body)
				: api.searchEpisodeSubtitles(mediaId, body));
			if (mine === turn)
				results = found.toSorted((a, b) => (b.download_count ?? 0) - (a.download_count ?? 0));
		} catch (e) {
			if (mine === turn) failed = errorText(e, 'The subtitle search failed.');
		}
	}
	onMount(search);

	function speak(code: string) {
		const next = code.trim().toLowerCase();
		if (!/^[a-z]{2,3}$/.test(next)) return;
		language = next;
		localStorage.setItem(REMEMBERED, next);
		void search();
	}

	async function add(r: SubtitleSearchResult) {
		adding = r.provider + r.id;
		try {
			onadded(
				await api.downloadSubtitleToSession(sessionId, {
					provider: r.provider,
					subtitle_id: r.id,
					language: r.language,
					is_forced: r.is_forced,
					is_hearing_impaired: r.is_hearing_impaired
				})
			);
			toasts.show('Subtitles added and turned on');
		} catch (e) {
			toasts.error('Could not add those subtitles', e);
		} finally {
			adding = null;
		}
	}
</script>

<SidePanel label="Find subtitles" size="pane" {onclose}>
	<h3>Languages</h3>
	<div class="languages">
		{#each offered as code (code)}
			<button aria-pressed={code === language} onclick={() => speak(code)}>{nameOf(code)}</button>
		{/each}
		<input
			aria-label="Another language, by its code"
			placeholder="Other, like jpn"
			maxlength="3"
			onchange={(e) => {
				speak(e.currentTarget.value);
				e.currentTarget.value = '';
			}}
		/>
	</div>
	<Switch
		label="Forced only"
		detail="Just the lines in another language"
		on={forced}
		onclick={() => {
			forced = !forced;
			void search();
		}}
	/>
	<h3>Results</h3>
	{#if failed}
		<p role="alert">{failed}</p>
	{:else if !results}
		<p role="status">Looking for subtitles</p>
	{:else}
		{#each results as r (r.provider + r.id)}
			<button
				class="result"
				data-row
				disabled={adding !== null}
				onclick={() => add(r)}
				aria-label="Add {titleOf(r)}"
			>
				<span>
					{titleOf(r)}
					<small>
						{[
							r.format.toUpperCase(),
							r.provider,
							r.download_count ? `${r.download_count.toLocaleString('en-GB')} downloads` : null
						]
							.filter(Boolean)
							.join(', ')}
					</small>
				</span>
				<b>{adding === r.provider + r.id ? 'Adding' : 'Add'}</b>
			</button>
		{:else}
			<p>No subtitles were found in {nameOf(language)}.</p>
		{/each}
	{/if}
</SidePanel>

<style>
	h3 {
		margin: 10px 12px 4px;
		color: var(--text-md);
		font: 600 14px var(--font);
	}
	p {
		margin: 4px 12px;
		color: var(--text-lo);
	}
	.languages {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		padding: 4px 10px 8px;
	}
	.languages button,
	input {
		min-height: 48px;
		padding: 0 16px;
		border: 0;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
		color: inherit;
		font: 600 15px var(--font);
	}
	input {
		width: 150px;
	}
	.languages [aria-pressed='true'] {
		background: var(--text-hi);
		color: #1b1812;
	}
	.result {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 52px;
		padding: 4px 12px;
		border-radius: 10px;
		font-weight: 500;
		text-align: left;
	}
	.result:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.1);
	}
	.result span {
		flex: 1;
	}
	.result b {
		color: var(--action);
		font-weight: 600;
	}
	small {
		display: block;
		color: var(--text-lo);
		font-size: 13px;
	}
</style>
