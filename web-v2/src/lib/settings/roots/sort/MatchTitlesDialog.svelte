<script lang="ts">
	import { Modal, errorText } from '@koblibs/ui';
	import { untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import type { ManualCandidate } from '#lib/api/media-roots.js';
	import FindTitle from '#lib/identify/FindTitle.svelte';
	import type { LibraryTitle } from '#lib/identify/library.js';
	import { manualCandidate } from '#lib/identify/pick.js';
	import Art from '#lib/ui/Art.svelte';
	import { plural } from '../detail/labels.js';
	import { addTitles } from './actions.js';
	import { clusters, type Cluster } from './groups.js';
	import type { SortRow } from './inbox.js';
	import type { Suggestions } from './suggest.svelte.js';

	let {
		rows,
		autoAdd,
		suggestions,
		onclose,
		ondone
	}: {
		rows: SortRow[];
		/** The folder adds on its own, so the films go straight into the library. */
		autoAdd: boolean;
		suggestions: Suggestions;
		onclose: () => void;
		ondone: (message: string) => void;
	} = $props();

	const titles = untrack(() => clusters(rows));
	const nameless = untrack(() => rows.filter((r) => !r.title).length);
	const chosen = new SvelteMap<string, ManualCandidate | LibraryTitle>();
	const left = new SvelteSet<string>();
	let choosing = $state<Cluster | null>(null);
	let busy = $state(false);
	let done = $state(0);
	let error = $state('');

	$effect(() => untrack(() => titles.forEach((c) => suggestions.want(c))));

	function choose(c: Cluster, as: ManualCandidate | LibraryTitle) {
		chosen.set(c.key, as);
		left.delete(c.key);
		choosing = null;
	}

	const matchOf = (c: Cluster) => chosen.get(c.key) ?? suggestions.get(c);
	const going = $derived(titles.filter((c) => matchOf(c) && !left.has(c.key)));
	const looking = $derived(titles.filter((c) => suggestions.looking(c)).length);

	async function apply() {
		busy = true;
		error = '';
		try {
			const list = going.map((c) => ({ ids: c.rows.map((r) => r.id), as: matchOf(c)! }));
			ondone(await addTitles(list, autoAdd, (n) => (done = n)));
		} catch (e) {
			error = errorText(e, 'Could not add the titles.');
			busy = false;
		}
	}
</script>

{#if choosing}
	{const c = $derived(choosing)}
	<FindTitle
		title="Which film is it?"
		type="movie"
		query={c.title}
		forLine="For {c.rows[0].item.file_name}"
		useLabel="Use this film"
		libraryLabel="Use this film"
		only={c.rows.some((r) => r.kind === 'added') ? 'sources' : undefined}
		onClose={() => (choosing = null)}
		onuse={async (s) => choose(c, manualCandidate(s))}
		onlibrary={async (t) => choose(c, t)}
	/>
{:else}
	<Modal
		title="Check the films"
		subtitle={looking ? `Looking up ${plural(looking, 'title')}…` : 'Untick any that are wrong.'}
		onClose={() => !busy && onclose()}
		width="820px"
		sheet
	>
		{#if error}<p class="bad" role="alert">{error}</p>{/if}
		<ul>
			{#each titles as c (c.key)}
				{const m = $derived(matchOf(c))}
				<li>
					<label class="tick">
						<input
							type="checkbox"
							checked={!!m && !left.has(c.key)}
							disabled={!m || busy}
							aria-label="Include {c.title}"
							onchange={() => (left.has(c.key) ? left.delete(c.key) : left.add(c.key))}
						/>
					</label>
					<span class="poster">
						{#if m}<Art src={m.poster_url} alt="" seed={m.title} ratio="2/3" />{/if}
					</span>
					<span class="t">
						{#if m}
							<strong>{m.title}{m.year ? ` (${m.year})` : ''}</strong>
						{:else}
							<strong class="bad">
								{suggestions.looking(c)
									? `Looking for ${c.title}…`
									: `No sure match for ${c.title}`}
							</strong>
						{/if}
						{#each c.rows as r (r.id)}<span class="muted small">
								{r.folder ? `${r.folder}/` : ''}{r.item.file_name}
							</span>{/each}
					</span>
					<button
						type="button"
						class="btn btn-quiet btn-sm"
						disabled={busy}
						onclick={() => (choosing = c)}
					>
						{m ? 'Change' : 'Search'}
					</button>
				</li>
			{/each}
		</ul>
		{#if nameless}
			<p class="muted small">
				{plural(nameless, 'file')} with no title in the name stay in To sort. Identify those on their
				own.
			</p>
		{/if}
		{#snippet footer()}
			<button type="button" class="btn btn-quiet" disabled={busy} onclick={onclose}>Cancel</button>
			<button
				type="button"
				class="btn btn-primary"
				disabled={busy || !going.length}
				onclick={apply}
			>
				{busy
					? `${done} of ${going.length}`
					: `${autoAdd ? 'Add' : 'Match'} ${plural(going.length, 'film')}`}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
		content-visibility: auto;
		contain-intrinsic-size: auto 70px;
	}
	li:first-child {
		border-top: 0;
	}
	.tick {
		display: grid;
		place-items: center;
		width: 36px;
		height: var(--hit);
	}
	.tick input {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.poster {
		flex: none;
		width: 36px;
		min-height: 54px;
		border-radius: 4px;
		overflow: hidden;
		background: var(--elev2);
	}
	.t {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		overflow-wrap: anywhere;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.bad {
		color: var(--warn);
	}
</style>
