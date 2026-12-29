<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import Search from '@lucide/svelte/icons/search';
	import { untrack } from 'svelte';
	import type { MediaRoot } from '#lib/api/types.js';
	import { joinMeta } from '#lib/media/format.js';
	import Art from '#lib/ui/Art.svelte';
	import { formatClash, searchLibrary, type LibraryTitle } from './library.js';
	import { sourceList } from './pick.js';

	let {
		type,
		initialQuery = '',
		fileNames = [],
		useLabel,
		onuse,
		onmanual
	}: {
		type: MediaRoot['media_type'];
		initialQuery?: string;
		/** The files going to the title, to warn where a book would lose one it has. */
		fileNames?: string[];
		useLabel: string;
		onuse: (t: LibraryTitle) => Promise<void>;
		onmanual?: () => void;
	} = $props();

	let query = $state(untrack(() => initialQuery));
	let results = $state.raw<LibraryTitle[] | null>(null);
	let searching = $state(false);
	let using = $state('');
	let error = $state('');

	let gen = 0;
	async function search() {
		const q = query.trim();
		if (!q) return;
		const mine = ++gen;
		searching = true;
		error = '';
		try {
			const found = await searchLibrary(type, q);
			if (mine === gen) results = found;
		} catch (e) {
			if (mine === gen) error = errorText(e, 'Search failed');
		} finally {
			if (mine === gen) searching = false;
		}
	}
	$effect(() => untrack(() => void search()));

	async function use(t: LibraryTitle) {
		using = t.library_id;
		try {
			await onuse(t);
		} finally {
			using = '';
		}
	}
</script>

<div class="library">
	<form
		role="search"
		onsubmit={(e) => {
			e.preventDefault();
			void search();
		}}
	>
		<label class="box">
			<Search size={18} aria-hidden="true" />
			<span class="sr-only">Search your library</span>
			<input type="search" bind:value={query} placeholder="Title" />
		</label>
		<button class="btn btn-quiet" disabled={!query.trim()}>
			{searching ? 'Searching…' : 'Search'}
		</button>
	</form>

	{#if error}
		<p class="err" role="alert">Search failed: {error}</p>
	{:else if results && !results.length}
		<p class="muted">Nothing in your library matches.</p>
	{:else if results}
		<ul aria-label="Titles in your library">
			{#each results as t (t.library_id)}
				{const clash = $derived(formatClash(fileNames, t.formats ?? []))}
				<li>
					<span class="poster">
						<Art src={t.poster_url} alt="" seed={t.title} ratio="2/3" />
					</span>
					<span class="t">
						<strong>{t.title}</strong>
						<span class="muted small">{joinMeta(t.year, t.byline)}</span>
						{#if clash.length}
							<span class="warn small">
								A book keeps one {sourceList(clash)} file, so only the last one added stays on it.
							</span>
						{/if}
					</span>
					<button
						type="button"
						class="btn btn-quiet btn-sm"
						disabled={!!using}
						aria-label="{useLabel}: {t.title}"
						onclick={() => use(t)}
					>
						{using === t.library_id ? 'Working…' : useLabel}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if onmanual}
		<p>
			<span class="muted">Not in your library yet?</span>
			<button type="button" class="link" onclick={onmanual}>Add it by hand</button>
		</p>
	{/if}
</div>

<style>
	.library {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	form {
		display: flex;
		gap: 8px;
	}
	.box {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 48px;
		padding: 0 16px;
		border-radius: var(--pill);
		background: var(--elev1);
		border: 1px solid var(--line);
		color: var(--text-lo);
	}
	.box:focus-within {
		border-color: var(--action);
	}
	.box input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--text-hi);
		font: inherit;
		font-size: var(--fs-lg);
		outline: none;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 12px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.poster {
		flex: none;
		width: 48px;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.t {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		overflow-wrap: anywhere;
	}
	li .btn {
		flex: none;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.warn {
		color: var(--warn);
	}
	.err {
		color: var(--err);
	}
	p {
		margin: 0;
	}
	.link {
		color: var(--action);
		font-weight: 600;
		min-height: var(--hit);
	}
</style>
