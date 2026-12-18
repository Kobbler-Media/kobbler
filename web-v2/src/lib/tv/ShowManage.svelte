<script lang="ts">
	import * as api from '#lib/api/index.js';
	import type { KobloadQualityProfile, MediaRoot, TvShow } from '#lib/api/index.js';
	import { ManageCard, Confirm, toasts } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { invalidateAll } from '$app/navigation';
	import SeasonDialog from './SeasonDialog.svelte';
	import MatchDialog from './MatchDialog.svelte';
	import TitleEditor from '#lib/library/editor/TitleEditor.svelte';
	import { showAdapter } from '#lib/library/editor/videoAdapter.js';
	import {
		AUTO_WANT,
		SEASON_AUTO_WANT,
		seasonLabel,
		sortedSeasons,
		unwantMessage
	} from './episodes.js';
	import { list } from '#lib/media/fields.js';
	import { act } from './act.js';

	let { show }: { show: TvShow } = $props();

	let busy = $state('');
	let addSeason = $state(false);
	let editing = $state<'' | 'details' | 'people' | 'sources'>('');
	let matching = $state(false);
	let confirmUnwant = $state(false);
	let profiles = $state<KobloadQualityProfile[] | null>(null);
	let roots = $state<MediaRoot[] | null>(null);
	let langs = $derived(show.preferred_languages?.join(', ') ?? '');

	const seasons = $derived(sortedSeasons(show.seasons));
	const missing = $derived(
		seasons.flatMap((s) => s.episodes ?? []).filter((e) => !e.is_in_library).length
	);
	const hasTmdb = $derived(
		typeof show.identifiers?.tmdb_id === 'string' || typeof show.identifiers?.tmdb_id === 'number'
	);

	$effect(() => {
		api
			.getKobloadQualityProfiles()
			.then((p) => (profiles = p.filter((x) => x.media_kind === 'tv')))
			.catch(() => (profiles = null));
		api
			.listMediaRoots()
			.then((r) => (roots = r.filter((x) => x.media_type === 'tv')))
			.catch(() => (roots = null));
	});

	async function run<T>(
		key: string,
		fn: () => Promise<T>,
		done: string | ((r: T) => string),
		failed: string
	) {
		busy = key;
		await act(fn, done, failed);
		busy = '';
	}

	function setMode(mode: string) {
		void run(
			'mode',
			() => api.setTvShowAutoWant(show.id, mode),
			'Saved',
			'Could not change what this show wants'
		);
	}

	function setRefreshPaused(paused: boolean) {
		void run(
			'paused',
			() => api.updateTvShow(show.id, { refresh_paused: paused }),
			paused ? 'Metadata stays as it is' : 'Metadata refreshes again',
			'Could not change metadata refresh'
		);
	}

	const kids = $derived(
		show.kids_override === true ? 'allow' : show.kids_override === false ? 'block' : 'auto'
	);
</script>

<div class="grid">
	<ManageCard title="Want this show">
		<select
			class="select"
			aria-label="Want this show"
			value={show.auto_want_mode || 'none'}
			disabled={busy === 'mode'}
			onchange={(e) => setMode(e.currentTarget.value)}
		>
			{#each AUTO_WANT as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
		</select>
		<p class="muted small">
			{AUTO_WANT.find((m) => m.id === (show.auto_want_mode || 'none'))?.help}
		</p>
	</ManageCard>

	<ManageCard title="Wanted episodes">
		<p class="muted small">
			{missing
				? `${missing} episode${missing === 1 ? ' is' : 's are'} not in your library.`
				: 'Every episode is in your library.'}
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !missing}
				onclick={() =>
					run(
						'want',
						() => api.wantAllMissing(show.id),
						'Wanted every missing episode',
						'Could not want missing episodes'
					)}
			>
				Want all missing
			</button>
			<button class="btn btn-quiet btn-sm" disabled={!!busy} onclick={() => (confirmUnwant = true)}>
				Remove all from Wanted…
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Downloads">
		{#if profiles}
			<label class="row">
				<span>Quality profile</span>
				<select
					class="select narrow"
					value={show.quality_profile_id ?? ''}
					disabled={!!busy}
					onchange={(e) =>
						run(
							'qp',
							() =>
								api.updateTvShow(show.id, { quality_profile_id: e.currentTarget.value || null }),
							'Quality profile saved',
							'Could not save the quality profile'
						)}
				>
					<option value="">Default</option>
					{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
				</select>
			</label>
		{/if}
		{#if roots && roots.length > 1}
			<label class="row">
				<span>Library folder</span>
				<select
					class="select narrow"
					value={show.media_root_id ?? ''}
					disabled={!!busy}
					onchange={(e) =>
						run(
							'root',
							() => api.updateTvShow(show.id, { media_root_id: e.currentTarget.value || null }),
							'Library folder saved',
							'Could not save the library folder'
						)}
				>
					<option value="">Default</option>
					{#each roots as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
				</select>
			</label>
		{/if}
		<form
			class="row"
			onsubmit={(e) => {
				e.preventDefault();
				const l = list(langs);
				void run(
					'langs',
					() => api.updateTvShow(show.id, { preferred_languages: l.length ? l : null }),
					'Preferred languages saved',
					'Could not save languages'
				);
			}}
		>
			<label class="grow">
				<span class="muted small">Preferred audio languages</span><input
					class="input"
					bind:value={langs}
					placeholder="en, ja"
				/>
			</label>
			<button class="btn btn-quiet btn-sm" disabled={!!busy}>Save</button>
		</form>
	</ManageCard>

	<ManageCard title="Seasons">
		<ul class="seasons">
			{#each seasons as s (s.id)}
				<li>
					<a href={route('/tv/seasons/[id]', { id: s.id })}>{seasonLabel(s)}</a>
					<select
						class="select narrow"
						aria-label="Auto-want for {seasonLabel(s)}"
						value={s.auto_want_mode || 'inherit'}
						disabled={!!busy}
						onchange={(e) =>
							run(
								'season',
								() => api.setSeasonAutoWant(s.id, e.currentTarget.value),
								`${seasonLabel(s)} auto-want updated`,
								'Could not update the season'
							)}
					>
						{#each SEASON_AUTO_WANT as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
					</select>
				</li>
			{/each}
		</ul>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (addSeason = true)}>Add a season</button>
		</div>
	</ManageCard>

	<ManageCard title="Details and match">
		<p class="muted small">
			Fix the title, artwork and credits by hand, pull the latest from the metadata source, or point
			the show at a different entry.
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !hasTmdb}
				title={hasTmdb ? undefined : 'This show is not matched yet'}
				onclick={() =>
					run(
						'refresh',
						() => api.refreshTvShowMetadata(show.id),
						'Refreshing details',
						'Could not refresh details'
					)}
			>
				Refresh details
			</button>
			<button class="btn btn-quiet btn-sm" onclick={() => (matching = true)}>Fix match…</button>
			<button class="btn btn-quiet btn-sm" onclick={() => (editing = 'details')}>
				Edit details…
			</button>
			<button class="btn btn-quiet btn-sm" onclick={() => (editing = 'people')}>
				Cast and crew…
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Analysis">
		<p class="muted small">
			Re-reads tracks, chapters, loudness and intro and credits markers from every episode file.
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					run(
						'analyze',
						() => api.runMediaAnalyzeShow(show.id),
						(r) =>
							r.enqueued
								? `Analysing ${r.enqueued} file${r.enqueued === 1 ? '' : 's'}`
								: 'No files to analyse',
						'Could not start analysis'
					)}
			>
				Analyse
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					run(
						'analyze',
						() => api.runMediaAnalyzeShow(show.id, true),
						(r) =>
							r.enqueued
								? `Re-analysing ${r.enqueued} file${r.enqueued === 1 ? '' : 's'} from scratch`
								: 'No files to analyse',
						'Could not start analysis'
					)}
			>
				Re-analyse from scratch
			</button>
		</div>
	</ManageCard>

	{#if auth.isAdmin}
		<ManageCard title="Kids profiles">
			<label class="row">
				<span class="muted small">Who can see this on a kids profile</span>
				<select
					class="select narrow"
					value={kids}
					disabled={busy === 'kids'}
					onchange={(e) => {
						const v = e.currentTarget.value;
						void run(
							'kids',
							() =>
								api.updateTvShow(show.id, {
									kids_override: v === 'allow' ? true : v === 'block' ? false : null
								}),
							'Kids access updated',
							'Could not update kids access'
						);
					}}
				>
					<option value="auto">
						Follow the rating{show.content_rating ? ` (${show.content_rating})` : ''}
					</option>
					<option value="allow">Always allow</option>
					<option value="block">Always hide</option>
				</select>
			</label>
			{#if show.kids_allowed !== undefined}<p class="muted small">
					{show.kids_allowed ? 'Shown on kids profiles' : 'Hidden from kids profiles'}
				</p>{/if}
		</ManageCard>
	{/if}

	<ManageCard title="Advanced">
		<label class="row">
			<span>Don't refresh metadata</span>
			<input
				type="checkbox"
				class="switch"
				checked={!!show.refresh_paused}
				disabled={busy === 'paused'}
				onchange={(e) => setRefreshPaused(e.currentTarget.checked)}
			/>
		</label>
		<p class="muted small">
			Keeps the details, artwork and episode list as they are, for a show you have fixed by hand.
		</p>
	</ManageCard>
</div>

{#if addSeason}<SeasonDialog
		showId={show.id}
		siblings={show.seasons}
		onClose={() => (addSeason = false)}
	/>{/if}
{#if editing}<TitleEditor
		adapter={showAdapter(show)}
		start={editing}
		onClose={() => (editing = '')}
	/>{/if}
{#if matching}<MatchDialog
		{show}
		onClose={() => (matching = false)}
		onCompare={() => ((matching = false), (editing = 'sources'))}
	/>{/if}
{#if confirmUnwant}
	<Confirm
		title="Remove every episode from Wanted?"
		message="Outstanding episodes of {show.title} stop being searched for. Episodes already in your library are not touched."
		confirmLabel="Remove from Wanted"
		onCancel={() => (confirmUnwant = false)}
		onConfirm={async () => {
			const r = await api.unwantAll(show.id);
			confirmUnwant = false;
			toasts.show(unwantMessage(r, 'show'));
			await invalidateAll();
		}}
	/>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
		gap: 16px;
		align-items: start;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: var(--hit);
	}
	.grow {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.narrow {
		width: auto;
		max-width: 60%;
	}
	.switch {
		width: 22px;
		height: 22px;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.seasons {
		list-style: none;
		margin: 0 0 8px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-height: 360px;
		overflow-y: auto;
	}
	.seasons li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.seasons a:hover {
		color: var(--action);
	}
</style>
