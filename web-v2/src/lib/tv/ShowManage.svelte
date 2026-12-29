<script lang="ts">
	import * as api from '#lib/api/index.js';
	import type { TvShow } from '#lib/api/index.js';
	import { ManageCard, Confirm, toasts } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { invalidateAll } from '$app/navigation';
	import SeasonDialog from './SeasonDialog.svelte';
	import MatchDialog from './MatchDialog.svelte';
	import TitleEditor from '#lib/library/editor/TitleEditor.svelte';
	import { leagueAdapter } from '#lib/library/editor/leagueAdapter.js';
	import { showAdapter } from '#lib/library/editor/videoAdapter.js';
	import ReleaseSearchCard from '#lib/sports/ReleaseSearchCard.svelte';
	import { unwantMessage } from './episodes.js';
	import { autoWant, seasonAutoWant, type ShowKind } from './kind.js';
	import DownloadSettings from '#lib/media/DownloadSettings.svelte';
	import { act } from './act.js';

	let { show, kind }: { show: TvShow; kind: ShowKind } = $props();
	const tv = $derived(kind.id === 'tv');
	const modes = $derived(autoWant(kind));
	const seasonModes = $derived(seasonAutoWant(kind));

	let busy = $state('');
	let addSeason = $state(false);
	let editing = $state<'' | 'details' | 'people' | 'sources'>('');
	let matching = $state(false);
	let confirmUnwant = $state(false);

	const seasons = $derived(kind.seasons(show.seasons));
	const missing = $derived(
		seasons.flatMap((s) => s.episodes ?? []).filter((e) => !e.is_in_library).length
	);
	const matched = $derived(['string', 'number'].includes(typeof show.identifiers?.[kind.source]));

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
			`Could not change what this ${kind.show} wants`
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
	<ManageCard title="Want this {kind.show}">
		<select
			class="select"
			aria-label="Want this {kind.show}"
			value={show.auto_want_mode || 'none'}
			disabled={busy === 'mode'}
			onchange={(e) => setMode(e.currentTarget.value)}
		>
			{#each modes as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
		</select>
		<p class="muted small">
			{modes.find((m) => m.id === (show.auto_want_mode || 'none'))?.help}
		</p>
	</ManageCard>

	<ManageCard title="Wanted {kind.episode}s">
		<p class="muted small">
			{missing
				? `${missing} ${kind.episode}${missing === 1 ? ' is' : 's are'} not in your library.`
				: `Every ${kind.episode} is in your library.`}
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !missing}
				onclick={() =>
					run(
						'want',
						() => api.wantAllMissing(show.id),
						`Wanted every missing ${kind.episode}`,
						`Could not want missing ${kind.episode}s`
					)}
			>
				Want all missing
			</button>
			<button class="btn btn-quiet btn-sm" disabled={!!busy} onclick={() => (confirmUnwant = true)}>
				Remove all from Wanted…
			</button>
		</div>
	</ManageCard>

	<DownloadSettings kind={kind.id} title={show} save={(c) => api.updateTvShow(show.id, c)} />

	<ManageCard title="Seasons">
		<ul class="seasons">
			{#each seasons as s (s.id)}
				<li>
					<a href={kind.seasonHref(s.id)}>{kind.seasonLabel(s)}</a>
					<select
						class="select narrow"
						aria-label="Auto-want for {kind.seasonLabel(s)}"
						value={s.auto_want_mode || 'inherit'}
						disabled={!!busy}
						onchange={(e) =>
							run(
								'season',
								() => api.setSeasonAutoWant(s.id, e.currentTarget.value),
								`${kind.seasonLabel(s)} auto-want updated`,
								'Could not update the season'
							)}
					>
						{#each seasonModes as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
					</select>
				</li>
			{/each}
		</ul>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (addSeason = true)}>Add a season</button>
		</div>
	</ManageCard>

	{#if !tv}<ReleaseSearchCard league={show} />{/if}

	<ManageCard title={tv ? 'Details and match' : 'Details'}>
		<p class="muted small">
			{tv
				? 'Fix the title, artwork and credits by hand, pull the latest from the metadata source, or point the show at a different entry.'
				: 'Fix the title and artwork by hand, or pull the latest from the metadata source.'}
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !matched}
				title={matched ? undefined : `This ${kind.show} is not matched yet`}
				onclick={() =>
					run(
						'refresh',
						() => kind.refresh(show.id),
						'Refreshing details',
						'Could not refresh details'
					)}
			>
				Refresh details
			</button>
			{#if tv}
				<button class="btn btn-quiet btn-sm" onclick={() => (matching = true)}>Fix match…</button>
			{/if}
			<button class="btn btn-quiet btn-sm" onclick={() => (editing = 'details')}>
				Edit details…
			</button>
			{#if tv}
				<button class="btn btn-quiet btn-sm" onclick={() => (editing = 'people')}>
					Cast and crew…
				</button>
			{/if}
		</div>
	</ManageCard>

	<ManageCard title="Analysis">
		<p class="muted small">
			Re-reads tracks, chapters, loudness and intro and credits markers from every {kind.episode} file.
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

	{#if auth.isAdmin && tv}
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
			Keeps the details, artwork and {kind.episode} list as they are, for a {kind.show} you have fixed
			by hand.
		</p>
	</ManageCard>
</div>

{#if addSeason}<SeasonDialog
		{kind}
		showId={show.id}
		siblings={show.seasons}
		onClose={() => (addSeason = false)}
	/>{/if}
{#if editing}<TitleEditor
		adapter={tv ? showAdapter(show) : leagueAdapter(show)}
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
		title="Remove every {kind.episode} from Wanted?"
		message="{show.title} stops being searched for. What is already in your library is not touched."
		confirmLabel="Remove from Wanted"
		onCancel={() => (confirmUnwant = false)}
		onConfirm={async () => {
			const r = await api.unwantAll(show.id);
			confirmUnwant = false;
			toasts.show(unwantMessage(r, kind.show, kind.episode));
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
