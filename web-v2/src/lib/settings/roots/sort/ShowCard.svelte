<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Disc from '@lucide/svelte/icons/disc-3';
	import { getDiscoverSeason, type DiscoverEpisode } from '#lib/api/discover.js';
	import Art from '#lib/ui/Art.svelte';
	import { plural } from '../detail/labels.js';
	import FileRow from './FileRow.svelte';
	import { better, entries, episodeLabel, type ShowGroup, type SortRow } from './inbox.js';

	let {
		group,
		selected,
		open,
		ontick,
		ontap,
		onadd,
		onselectall,
		onchange,
		onskip,
		onkeep,
		onfind
	}: {
		group: ShowGroup;
		selected: string[];
		open: string;
		ontick: (id: string, e: MouseEvent) => void;
		ontap: (id: string, e: MouseEvent) => void;
		onadd: (rows: SortRow[]) => void;
		onselectall: (rows: SortRow[]) => void;
		onchange: (row: SortRow) => void;
		onskip: (rows: SortRow[]) => void;
		onkeep: (keep: SortRow, drop: SortRow[]) => void;
		onfind: (rows: SortRow[]) => void;
	} = $props();

	let seasons = $state<Record<number, DiscoverEpisode[]>>({});
	let expanded = $state(false);

	$effect(() => {
		const c = group.candidate;
		if (!c || !['tmdb', 'tvdb'].includes(c.provider)) return;
		for (const s of group.seasons) {
			if (seasons[s]) continue;
			getDiscoverSeason(c.provider, String(c.provider_id), s).then(
				(d) => (seasons = { ...seasons, [s]: d.episodes }),
				() => {}
			);
		}
	});

	const ready = $derived(group.rows.filter((r) => r.kind === 'ready' || r.kind === 'check'));
	const pickable = $derived(group.rows.filter((r) => r.kind !== 'dupe'));
	const allOn = $derived(pickable.length > 0 && pickable.every((r) => selected.includes(r.id)));
	const dupes = $derived(
		new Set(group.rows.filter((r) => r.kind === 'dupe').map((r) => `${r.season}|${r.episodes[0]}`))
			.size
	);
	const doubles = $derived(group.rows.filter((r) => r.episodes.length > 1).length);
	const line = $derived(
		[
			plural(group.rows.length, 'file'),
			dupes ? `${plural(dupes, 'episode')} ${dupes === 1 ? 'has' : 'have'} two files` : '',
			doubles ? plural(doubles, 'double episode') : ''
		]
			.filter(Boolean)
			.join(' · ')
	);

	function epTitle(r: SortRow): string {
		const n = r.episodes[0];
		const fromProvider =
			r.season != null && n != null
				? seasons[r.season]?.find((e) => e.episode_number === n)?.title
				: null;
		const read = r.item.interpretation?.episode_title;
		return (
			fromProvider ??
			(typeof read === 'string' && read ? read : n != null ? `Episode ${n}` : r.item.file_name)
		);
	}

	function strip(season: number) {
		const eps = seasons[season];
		if (!eps?.length) return [];
		const here = new Map<number, SortRow[]>();
		for (const r of group.rows)
			if (r.season === season) for (const e of r.episodes) here.set(e, [...(here.get(e) ?? []), r]);
		return eps.map((e) => {
			const files = here.get(e.episode_number) ?? [];
			const state = files.length > 1 ? 'two' : files.length ? 'here' : 'not';
			return {
				n: e.episode_number,
				state,
				label: `Episode ${e.episode_number}: ${state === 'two' ? 'two files' : state === 'here' ? 'arriving' : 'not in this batch'}`
			};
		});
	}

	function gaps(cells: { n: number; state: string }[]): string {
		const missing = cells.filter((c) => c.state === 'not').map((c) => c.n);
		if (!missing.length) return 'Every episode of the season is here';
		const runs: string[] = [];
		for (let i = 0; i < missing.length;) {
			let j = i;
			while (j + 1 < missing.length && missing[j + 1] === missing[j] + 1) j++;
			runs.push(i === j ? `${missing[i]}` : `${missing[i]} to ${missing[j]}`);
			i = j + 1;
		}
		return `Not in this batch: ${runs.length === 1 && !runs[0].includes(' ') ? 'episode' : 'episodes'} ${runs.join(', ')}`;
	}

	const SHOWN = 8;
	const list = $derived(entries(group.rows));
	const visible = $derived(expanded || list.length <= SHOWN + 2 ? list : list.slice(0, SHOWN));
</script>

<section class="card" aria-label={group.title}>
	<div class="head">
		{#if group.unplaced}
			<span class="disc" aria-hidden="true"><Disc size={24} /></span>
		{:else}
			<span class="poster"><Art src={group.art} alt="" seed={group.title} ratio="2/3" /></span>
		{/if}
		<div class="t">
			<span class="name">
				<strong>{group.unplaced ? "Couldn't place" : group.title}</strong>
				{#if group.year}<span class="muted">{group.year}</span>{/if}
			</span>
			<span class="line">{line}</span>
			{#if group.unplaced}<span class="muted small">
					From the folder {group.title}. Select them and say which show and episodes they are.
				</span>{/if}
		</div>
		{#if group.unplaced}
			<button
				type="button"
				class="btn btn-ghost sel"
				aria-pressed={allOn}
				onclick={() => onselectall(pickable)}
			>
				<span class="mark" class:on={allOn} aria-hidden="true">
					{#if allOn}<Check size={14} strokeWidth={3.2} />{/if}
				</span>{allOn ? 'Clear' : `Select all ${pickable.length}`}
			</button>
		{:else if ready.length}
			<button type="button" class="btn btn-ghost" onclick={() => onadd(ready)}>
				Add {plural(ready.length, 'episode')}
			</button>
		{/if}
	</div>

	{#if !group.unplaced}
		{#each group.seasons as s (s)}
			{@const cells = strip(s)}
			{#if cells.length}
				<div class="strip">
					<span class="season">{s === 0 ? 'Specials' : `Season ${s}`}</span>
					<ol aria-label="Episodes in {s === 0 ? 'Specials' : `season ${s}`}">
						{#each cells as c (c.n)}<li class={c.state} title={c.label} aria-label={c.label}>
								E{c.n}
							</li>{/each}
					</ol>
					<span class="muted small">{gaps(cells)}</span>
				</div>
			{/if}
		{/each}
	{/if}

	<div class="rows">
		{#each visible as e (e.type === 'file' ? e.row.id : e.key)}
			{#if e.type === 'file'}
				{@const r = e.row}
				<FileRow
					row={r}
					lead={episodeLabel(r)}
					title={group.unplaced ? r.item.file_name : epTitle(r)}
					sub={group.unplaced ? r.why : r.item.file_name}
					badge={r.episodes.length > 1 ? 'Double episode' : undefined}
					selected={selected.includes(r.id)}
					open={open === r.id}
					ontick={(ev) => ontick(r.id, ev)}
					ontap={(ev) => ontap(r.id, ev)}
				>
					{#snippet actions()}
						<button type="button" class="btn btn-quiet btn-sm" onclick={() => onchange(r)}>
							{group.unplaced ? 'Say which episode' : 'Change episode'}
						</button>
						{#if r.kind === 'check'}<button
								type="button"
								class="btn btn-quiet btn-sm"
								onclick={() => onfind([r])}
							>
								Different show
							</button>{/if}
						<button type="button" class="btn btn-ghost btn-sm" onclick={() => onskip([r])}>
							Skip this file
						</button>
					{/snippet}
				</FileRow>
			{:else}
				{@const best = better(e.rows)}
				<div class="dupe">
					<p class="what">
						<strong>{episodeLabel(e.rows[0])}</strong>
						<span>{epTitle(e.rows[0])}</span>
						<span class="warn">Two files for this episode. Keep the better one.</span>
					</p>
					<div class="choices" role="group" aria-label="Which file to keep">
						{#each e.rows as r (r.id)}
							<button
								type="button"
								class="choice"
								onclick={() =>
									onkeep(
										r,
										e.rows.filter((x) => x !== r)
									)}
							>
								<span class="q">
									{r.quality || 'Unknown quality'}{#if r === best}<span class="ok">
											Better picture
										</span>{/if}
								</span>
								<span class="muted file">{r.item.file_name}</span>
								<span class="keep">Keep this one</span>
							</button>
						{/each}
					</div>
					<p class="muted small">
						The other file stays in the folder and is skipped. Nothing is deleted.
					</p>
				</div>
			{/if}
		{/each}
		{#if visible.length < list.length}
			<button type="button" class="btn btn-quiet showall" onclick={() => (expanded = true)}>
				Show all {plural(list.length, 'file')}
			</button>
		{/if}
	</div>
</section>

<style>
	.card {
		border-radius: var(--r4);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 16px;
		padding: 16px 16px 14px 20px;
	}
	.poster,
	.disc {
		width: 56px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.disc {
		height: 84px;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 1px dashed var(--text-xlo);
		color: var(--text-lo);
	}
	.t {
		flex: 1 1 240px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
	}
	.name strong {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
	}
	.line {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.small {
		font-size: var(--fs-sm);
	}
	.sel {
		gap: 8px;
	}
	.mark {
		width: 20px;
		height: 20px;
		border-radius: 6px;
		border: 2px solid var(--text-xlo);
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--on-action);
	}
	.mark.on {
		background: var(--action);
		border-color: var(--action);
	}
	.strip {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 14px;
		padding: 0 16px 14px 20px;
	}
	.season {
		width: 76px;
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	ol li {
		width: 34px;
		height: 24px;
		border-radius: var(--r1);
		border: 1px solid var(--line);
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--text-xlo);
	}
	ol li.here {
		background: var(--ok);
		border-color: var(--ok);
		color: var(--bg);
	}
	ol li.two {
		background: var(--action);
		border-color: var(--action);
		color: var(--on-action);
	}
	.dupe {
		border-top: 1px solid var(--line-soft);
		padding: 14px 16px 16px 24px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		background: var(--elev2);
	}
	.what {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		align-items: baseline;
	}
	.warn {
		color: var(--warn);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.choices {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
		gap: 10px;
	}
	.choice {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
		padding: 12px 14px;
		border-radius: var(--r3);
		border: 1px solid var(--line);
		background: var(--elev1);
		text-align: left;
		min-width: 0;
	}
	.choice:hover {
		border-color: var(--action);
	}
	.q {
		font-weight: 600;
	}
	.ok {
		color: var(--ok);
		font-size: var(--fs-sm);
		margin-left: 8px;
	}
	.file {
		font-size: var(--fs-sm);
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.keep {
		color: var(--action);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.showall {
		width: 100%;
		border-radius: 0;
		border-top: 1px solid var(--line-soft);
	}
	@media (max-width: 699px) {
		.head {
			padding: 14px;
		}
		.strip {
			padding: 0 14px 12px;
		}
		.season {
			width: auto;
		}
	}
</style>
