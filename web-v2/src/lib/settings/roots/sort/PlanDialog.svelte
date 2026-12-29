<script lang="ts">
	import { Modal, errorText } from '@koblibs/ui';
	import { untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { getDiscoverSeason } from '#lib/api/discover.js';
	import type { EpisodePlacement, ManualCandidate } from '#lib/api/media-roots.js';
	import { getTvShow } from '#lib/api/tv.js';
	import type { TvSeason } from '#lib/api/types.js';
	import FindTitle from '#lib/identify/FindTitle.svelte';
	import { isLibraryTitle, type LibraryTitle } from '#lib/identify/library.js';
	import { manualCandidate } from '#lib/identify/pick.js';
	import Art from '#lib/ui/Art.svelte';
	import { plural, type RootMediaType } from '../detail/labels.js';
	import type { SortRow } from './inbox.js';
	import {
		episodesText,
		keepBetter,
		linkIssues,
		newEpisodes,
		numberInOrder,
		parseEpisodes,
		placements,
		planGaps,
		planIssues,
		runs,
		startPlan,
		type PlanIssue,
		type PlanRow
	} from './plan.js';

	type Show = ManualCandidate | LibraryTitle;
	interface Named {
		episode_number: number;
		title: string | null;
	}

	let {
		rows,
		type,
		autoAdd,
		show: initialShow,
		query,
		onclose,
		onapply
	}: {
		rows: SortRow[];
		type: RootMediaType;
		/** The folder adds on its own, so the episodes go straight into the library. */
		autoAdd: boolean;
		show: Show | null;
		query: string;
		onclose: () => void;
		onapply: (show: Show, placements: EpisodePlacement[]) => void;
	} = $props();

	let show = $state.raw<Show | null>(untrack(() => initialShow));
	let finding = $state(untrack(() => !initialShow));
	let plan = $state.raw<PlanRow[]>(untrack(() => startPlan(rows)));
	let season = $state(untrack(() => plan.find((p) => p.season != null)?.season ?? 1));
	let start = $state(1);
	const seasons = new SvelteMap<number, Named[]>();
	let known = $state.raw(false);
	let loadError = $state('');

	const library = $derived(!!show && isLibraryTitle(show));
	/** Placing by provider only takes files of a TV folder that are still waiting. */
	const libraryOnly = $derived(type !== 'tv' || rows.some((r) => r.kind === 'added'));

	function choose(next: Show) {
		seasons.clear();
		known = false;
		loadError = '';
		show = next;
		finding = false;
	}

	$effect(() => {
		const s = show;
		if (!s || !isLibraryTitle(s)) return;
		getTvShow(s.library_id).then(
			(full) => {
				if (show !== s) return;
				for (const x of full.seasons ?? []) seasons.set(x.season_sort_order, named(x));
				known = true;
			},
			(e) => {
				if (show === s) loadError = errorText(e, 'Unknown error');
			}
		);
	});
	const named = (s: TvSeason): Named[] =>
		(s.episodes ?? []).map((e) => ({ episode_number: e.episode_sort_order, title: e.title }));

	const wanted = $derived(
		[...new Set(plan.map((p) => p.season).filter((s): s is number => s != null))].join()
	);
	$effect(() => {
		const s = show;
		const list = wanted ? wanted.split(',').map(Number) : [];
		if (!s || isLibraryTitle(s) || !['tmdb', 'tvdb'].includes(s.provider)) return;
		for (const n of list) {
			if (untrack(() => seasons.has(n))) continue;
			getDiscoverSeason(s.provider, String(s.provider_id), n).then(
				(d) => {
					if (show === s) seasons.set(n, d.episodes);
				},
				() => {}
			);
		}
	});

	const lengths = $derived(
		new Map(
			[...seasons]
				.filter(([, e]) => e.length)
				.map(([n, e]) => [n, Math.max(...e.map((x) => x.episode_number))])
		)
	);
	const issues = $derived(library ? linkIssues(plan) : planIssues(plan, lengths));
	const count = (i: PlanIssue) => [...issues.values()].filter((x) => x === i).length;
	const clashes = $derived(count('clash'));
	const unnumbered = $derived(count('season') + count('episode'));
	const past = $derived(count('past'));
	const doubles = $derived(count('double'));
	const gaps = $derived(library ? [] : planGaps(plan, lengths));
	const made = $derived(
		library && known
			? newEpisodes(
					plan,
					new Map([...seasons].map(([n, eps]) => [n, eps.map((e) => e.episode_number)]))
				)
			: []
	);
	const ready = $derived(doubles ? null : placements(plan));
	/** Linking to the library adds at once, whatever the folder's setting. */
	const adds = $derived(library || autoAdd);
	const ticked = $derived(plan.filter((p) => p.include).length);

	const WARNING: Record<PlanIssue, string> = {
		season: 'Needs a season and an episode',
		episode: 'Needs an episode',
		clash: 'Another file here is the same episode',
		past: 'Past the last episode of the season',
		double: 'Pick one episode'
	};

	const titleOf = (p: PlanRow) =>
		p.episodes
			.map((e) => seasons.get(p.season ?? -1)?.find((x) => x.episode_number === e)?.title)
			.filter(Boolean)
			.join(' / ');

	function set(id: string, change: Partial<PlanRow>) {
		plan = plan.map((p) => (p.row.id === id ? { ...p, ...change } : p));
	}
	const whole = (v: string) => (/^\d{1,4}$/.test(v.trim()) ? Number(v) : null);
</script>

{#if finding}
	<FindTitle
		title={type === 'sport' ? 'Which league are they?' : 'Which show are they?'}
		{type}
		only={libraryOnly ? 'library' : undefined}
		onClose={() => (show ? (finding = false) : onclose())}
		query={show?.title ?? query}
		forLine={rows.length === 1
			? `For ${rows[0].item.file_name}`
			: `For ${plural(rows.length, 'file')}. Next you check which episode each one is.`}
		useLabel="Use this show"
		libraryLabel="Pick episodes"
		onuse={async (s) => choose(manualCandidate(s))}
		onlibrary={async (t) => choose(t)}
	/>
{:else if show}
	{const s = $derived(show)}
	<Modal
		title="Check the episodes"
		subtitle={adds
			? 'Nothing is added until you press the button.'
			: 'They wait here, ready to add, until you add them.'}
		onClose={onclose}
		width="980px"
		sheet
	>
		<div class="body">
			<div class="top">
				<button type="button" class="show" onclick={() => (finding = true)}>
					<span class="poster"><Art src={s.poster_url} alt="" seed={s.title} ratio="2/3" /></span>
					<span class="t">
						<strong>{s.title}</strong>
						{#if s.year}<span class="muted">{s.year}</span>{/if}
					</span>
					<span class="change">Change</span>
				</button>
				<form
					class="number"
					onsubmit={(e) => {
						e.preventDefault();
						plan = numberInOrder(plan, season, start, unnumbered > 0);
					}}
				>
					<label>Season <input class="input" type="number" min="0" bind:value={season} /></label>
					<label>
						from episode <input class="input" type="number" min="1" bind:value={start} />
					</label>
					<button class="btn btn-quiet btn-sm">
						{unnumbered ? `Number the ${unnumbered} without one` : 'Renumber in this order'}
					</button>
				</form>
			</div>

			<ul class="notes" aria-live="polite">
				{#if clashes}
					<li class="bad">
						{plural(clashes, 'file')} are the same episode as another one here. All are added, as versions,
						unless you untick some.
						<button type="button" class="link" onclick={() => (plan = keepBetter(plan))}>
							Keep the better ones
						</button>
					</li>
				{/if}
				{#if unnumbered}
					<li class="bad">
						{plural(unnumbered, 'file')} still need a season and episode, or untick them.
					</li>
				{/if}
				{#if doubles}
					<li class="bad">
						A file can go on one episode of a show picked from your library. Pick one for {plural(
							doubles,
							'file'
						)}.
					</li>
				{/if}
				{#if loadError}
					<li class="bad">Could not load the show's episodes: {loadError}</li>
				{/if}
				{#if made.length}
					<li>
						{s.title} has no {made.slice(0, 5).join(', ')}{made.length > 5
							? ` and ${made.length - 5} more`
							: ''} yet. {made.length === 1 ? 'It is' : 'They are'} made when you add the files.
					</li>
				{/if}
				{#if past}
					<li class="bad">{plural(past, 'file')} go past the end of the season.</li>
				{/if}
				{#each gaps as g (g.season)}
					<li>
						Season {g.season} has no file for {g.missing.length === 1 ? 'episode' : 'episodes'}
						{runs(g.missing)}.
					</li>
				{/each}
				{#if !issues.size && !gaps.length && !loadError}
					<li class="ok">
						{library ? 'Every file has its own episode.' : 'No clashes and no gaps.'}
					</li>
				{/if}
			</ul>

			<ul class="plan" aria-label="Files and their episodes">
				{#each plan as p (p.row.id)}
					{const issue = $derived(issues.get(p.row.id))}
					<li class={{ off: !p.include, issue }}>
						<label class="tick">
							<input
								type="checkbox"
								checked={p.include}
								aria-label="Include {p.row.item.file_name}"
								onchange={() => set(p.row.id, { include: !p.include })}
							/>
						</label>
						<span class="file">
							<span class="name">{p.row.item.file_name}</span>
							<span class="muted small">{p.row.folder || 'Top of the media folder'}</span>
						</span>
						<span class="where">
							<label>
								S<input
									class="input"
									inputmode="numeric"
									aria-label="Season of {p.row.item.file_name}"
									value={p.season ?? ''}
									disabled={!p.include}
									onchange={(e) => set(p.row.id, { season: whole(e.currentTarget.value) })}
								/>
							</label>
							<label>
								E<input
									class="input wide"
									aria-label="Episode of {p.row.item.file_name}"
									value={episodesText(p.episodes)}
									disabled={!p.include}
									onchange={(e) =>
										set(p.row.id, { episodes: parseEpisodes(e.currentTarget.value) })}
								/>
							</label>
						</span>
						<span class={['says', { bad: !!issue }]}>
							{issue ? WARNING[issue] : p.include ? titleOf(p) : 'Left to sort later'}
						</span>
					</li>
				{/each}
			</ul>
			{#if !library}<p class="muted small">A file with two episodes takes "3-4".</p>{/if}
		</div>
		{#snippet footer()}
			<button type="button" class="btn btn-quiet" onclick={onclose}>Cancel</button>
			<button
				type="button"
				class="btn btn-primary"
				disabled={!ready}
				onclick={() => ready && onapply(s, ready)}
			>
				{adds ? 'Add' : 'Match'}
				{plural(ticked, 'file')} to {s.title}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	.body {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-top: 4px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 24px;
	}
	.show {
		flex: 1 1 280px;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 14px 8px 8px;
		border-radius: var(--r3);
		border: 1px solid var(--line);
		text-align: left;
	}
	.poster {
		width: 40px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.t {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.change,
	.link {
		color: var(--action);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.link {
		min-height: 32px;
	}
	.number {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.number .input {
		width: 84px;
		margin-left: 4px;
	}
	.notes {
		list-style: none;
		margin: 0;
		padding: 0;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.bad {
		color: var(--warn);
	}
	.ok {
		color: var(--ok);
	}
	.plan {
		list-style: none;
		margin: 0;
		padding: 0;
		border-radius: var(--r3);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.plan li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto 210px;
		align-items: center;
		gap: 4px 14px;
		padding: 6px 12px 6px 0;
		border-top: 1px solid var(--line-soft);
		content-visibility: auto;
		contain-intrinsic-size: auto 58px;
	}
	.plan li:first-child {
		border-top: 0;
	}
	.plan .issue {
		background: color-mix(in srgb, var(--warn) 8%, transparent);
	}
	.off .file {
		opacity: 0.5;
	}
	.tick {
		display: grid;
		place-items: center;
		width: var(--hit);
		height: var(--hit);
	}
	.tick input {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.file {
		display: flex;
		flex-direction: column;
		overflow-wrap: anywhere;
	}
	.name {
		font-weight: 600;
	}
	.small {
		font-size: var(--fs-sm);
		margin: 0;
	}
	.where {
		display: flex;
		gap: 8px;
		color: var(--text-lo);
		font-weight: 600;
	}
	.where .input {
		width: 56px;
		min-height: 40px;
		margin-left: 5px;
		padding: 0 6px;
		text-align: center;
	}
	.where .wide {
		width: 68px;
	}
	.says {
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	@media (max-width: 699px) {
		.plan li {
			grid-template-columns: auto minmax(0, 1fr) auto;
		}
		.file {
			grid-column: 2 / -1;
		}
		.says {
			grid-column: 2;
			grid-row: 2;
		}
		.where {
			grid-column: 3;
			grid-row: 2;
		}
	}
</style>
