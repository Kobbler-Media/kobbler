<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { untrack } from 'svelte';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import { getDiscoverSeason, type DiscoverEpisode } from '#lib/api/discover.js';
	import { placeEpisodes, type ManualCandidate } from '#lib/api/media-roots.js';
	import IdentifyDialog from '#lib/identify/IdentifyDialog.svelte';
	import { manualCandidate } from '#lib/identify/pick.js';
	import Art from '#lib/ui/Art.svelte';
	import { plural } from '../detail/labels.js';
	import { placeNote, type SortRow } from './inbox.js';

	let {
		rows,
		show: initialShow,
		onclose,
		ondone
	}: {
		rows: SortRow[];
		show: ManualCandidate | null;
		onclose: () => void;
		ondone: () => void;
	} = $props();

	let show = $state<ManualCandidate | null>(untrack(() => initialShow));
	let order = $state<SortRow[]>(untrack(() => [...rows]));
	let season = $state(untrack(() => rows.find((r) => r.season != null)?.season ?? 1));
	let start = $state(untrack(() => rows.find((r) => r.episodes.length)?.episodes[0] ?? 1));
	let finding = $state(untrack(() => !initialShow));
	let episodes = $state<DiscoverEpisode[] | null>(null);
	let busy = $state(false);

	$effect(() => {
		const s = show;
		const n = season;
		episodes = null;
		if (!s || !['tmdb', 'tvdb'].includes(s.provider)) return;
		getDiscoverSeason(s.provider, String(s.provider_id), n).then(
			(d) => {
				if (show === s && season === n) episodes = d.episodes;
			},
			() => {}
		);
	});

	const length = $derived(
		episodes?.length ? Math.max(...episodes.map((e) => e.episode_number)) : null
	);
	const note = $derived(placeNote(start, order.length, length));
	const titleOf = (n: number) =>
		episodes?.find((e) => e.episode_number === n)?.title ??
		(episodes ? 'Past the last episode' : `Episode ${n}`);

	function move(i: number, by: number) {
		const j = i + by;
		if (j < 0 || j >= order.length) return;
		const next = [...order];
		[next[i], next[j]] = [next[j], next[i]];
		order = next;
	}

	async function place() {
		if (!show) return;
		busy = true;
		try {
			const r = await placeEpisodes({
				...show,
				file_ids: order.map((x) => x.id),
				season,
				start_episode: start
			});
			toasts.show(`Placed ${plural(r.placed, 'episode')} in ${show.title}. They are ready to add.`);
			ondone();
		} catch (e) {
			toasts.error('Could not place the files', e);
		} finally {
			busy = false;
		}
	}
</script>

{#snippet stepper(label: string, value: number, min: number, set: (v: number) => void)}
	<div class="step">
		<span class="cap">{label}</span>
		<div class="ctl">
			<button
				type="button"
				aria-label="{label}: less"
				disabled={value <= min}
				onclick={() => set(value - 1)}
			>
				-
			</button>
			<span class="v" aria-live="polite">{value}</span>
			<button type="button" aria-label="{label}: more" onclick={() => set(value + 1)}>+</button>
		</div>
	</div>
{/snippet}

{#if finding}
	<IdentifyDialog
		title="Which show are they?"
		onClose={() => (show ? (finding = false) : onclose())}
		domain="video"
		kinds={['tv']}
		initialQuery={initialShow?.title ?? ''}
		useLabel="Use this show"
		onuse={async (s) => {
			show = manualCandidate(s);
			finding = false;
		}}
	/>
{:else if show}
	<Modal
		title="These {order.length} files are"
		onClose={() => !busy && onclose()}
		width="560px"
		sheet
	>
		<div class="body">
			<button type="button" class="show" onclick={() => (finding = true)}>
				<span class="poster">
					<Art src={show.poster_url} alt="" seed={show.title} ratio="2/3" />
				</span>
				<span class="t">
					<strong>{show.title}</strong>{#if show.year}<span class="muted">{show.year}</span>{/if}
				</span>
				<span class="change">Change</span>
			</button>
			<div class="steps">
				{@render stepper('Season', season, 0, (v) => (season = v))}
				{@render stepper('Starting at episode', start, 1, (v) => (start = v))}
			</div>
			<p class="note" class:over={note.over}>{note.text}</p>
			<ol class="map" aria-label="How the files will be numbered">
				{#each order as r, i (r.id)}
					<li>
						<span class="ep">E{start + i}</span>
						<span class="t">
							<span class="name">{titleOf(start + i)}</span><span class="muted file">
								{r.item.file_name}
							</span>
						</span>
						<span class="mv">
							<button
								type="button"
								class="icon-btn"
								aria-label="Move {r.item.file_name} up"
								disabled={i === 0}
								onclick={() => move(i, -1)}
							>
								<ArrowUp size={16} />
							</button>
							<button
								type="button"
								class="icon-btn"
								aria-label="Move {r.item.file_name} down"
								disabled={i === order.length - 1}
								onclick={() => move(i, 1)}
							>
								<ArrowDown size={16} />
							</button>
						</span>
					</li>
				{/each}
			</ol>
			<p class="muted small">Numbered in the order shown. Move a file to change it.</p>
		</div>
		{#snippet footer()}
			<button type="button" class="btn btn-quiet" disabled={busy} onclick={onclose}>Cancel</button>
			<button type="button" class="btn btn-primary" disabled={busy} onclick={place}>
				{busy ? 'Placing…' : `Place ${plural(order.length, 'episode')}`}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	.body {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.show {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 14px 8px 8px;
		border-radius: var(--r3);
		border: 1px solid var(--line);
		background: var(--elev1);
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
		gap: 2px;
	}
	.change {
		color: var(--action);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}
	.step {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.cap {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.ctl {
		display: flex;
		align-items: center;
		gap: 4px;
		height: var(--hit);
		padding: 0 2px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		background: var(--elev1);
	}
	.ctl button {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		font-size: var(--fs-xl);
	}
	.ctl button:hover:not(:disabled) {
		background: var(--elev2);
	}
	.v {
		min-width: 28px;
		text-align: center;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--fs-lg);
	}
	.note {
		margin: 0;
		font-weight: 600;
		font-size: var(--fs-sm);
		color: var(--ok);
	}
	.note.over {
		color: var(--err);
	}
	.map {
		list-style: none;
		margin: 0;
		padding: 0;
		border-radius: var(--r3);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.map li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 8px 6px 12px;
		border-top: 1px solid var(--line-soft);
	}
	.map li:first-child {
		border-top: 0;
	}
	.ep {
		width: 44px;
		flex: none;
		font-family: var(--font-display);
		font-weight: 700;
	}
	.name {
		font-weight: 600;
	}
	.file {
		font-size: var(--fs-sm);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.mv {
		display: flex;
		flex: none;
	}
	.small {
		font-size: var(--fs-sm);
		margin: 0;
	}
</style>
