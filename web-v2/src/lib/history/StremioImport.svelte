<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import {
		getStremioHistory,
		importStremioHistory,
		setStremioHouseholdIsMine,
		stopStremioImport,
		type StremioHistoryItem
	} from '#lib/api/discover.js';
	import Rows from '#lib/manage/Rows.svelte';
	import Row from '#lib/manage/Row.svelte';
	import Segmented from '#lib/manage/Segmented.svelte';
	import { invalidateAll } from '$app/navigation';
	import { SettingRow, StatusPill, Switch, toasts } from '@koblibs/ui';
	import {
		STREMIO_FILTERS,
		stremioMeta,
		stremioVisible,
		titles,
		type StremioFilter
	} from './history.js';

	let {
		initial,
		householdIsMine
	}: { initial: StremioHistoryItem[]; householdIsMine: boolean | null } = $props();

	let items = $derived(initial);
	let mine = $derived(householdIsMine);
	let q = $state('');
	let filter = $state<StremioFilter>('new');
	let picked = $state(new Set<string>());
	let busy = $state(false);

	const visible = $derived(stremioVisible(items, filter, q));
	const open = $derived(visible.filter((i) => !i.imported));

	function toggle(id: string) {
		const next = new Set(picked);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		picked = next;
	}

	async function reload() {
		items = (await getStremioHistory()).items;
	}

	async function bringIn() {
		busy = true;
		try {
			const { selected } = await importStremioHistory([...picked]);
			toasts.show(`Marking ${titles(selected)} watched. Up next picks them up shortly.`);
			picked = new Set();
			await reload();
		} catch (e) {
			toasts.error('Could not bring those in', e);
		} finally {
			busy = false;
		}
	}

	async function claim(on: boolean) {
		mine = on;
		try {
			await setStremioHouseholdIsMine(on);
			await invalidateAll();
		} catch (e) {
			mine = !on;
			toasts.error('Could not change that', e);
		}
	}

	async function stop(i: StremioHistoryItem) {
		busy = true;
		try {
			await stopStremioImport(i.stremio_id);
			toasts.show(`Stopped following ${i.title}`);
			await reload();
		} catch (e) {
			toasts.error(`Could not stop following ${i.title}`, e);
		} finally {
			busy = false;
		}
	}
</script>

<p class="intro muted">
	Pick what you watched on the shared Stremio account. Kobbler marks it watched for you only, so Up
	next finds the next episode or season. Titles you bring in keep following Stremio until you stop
	them.
</p>

{#if mine !== null}
	<div class="claim">
		<SettingRow
			label="Everything on this account is mine"
			help="When off, only titles you bring in count towards your history and For you."
		>
			<Switch checked={mine} label="Everything on this account is mine" onchange={claim} />
		</SettingRow>
	</div>
{/if}

<div class="tools">
	<label class="search">
		<Search size={18} aria-hidden="true" />
		<input
			class="input"
			type="search"
			placeholder="Find a title"
			aria-label="Find a title"
			bind:value={q}
		/>
	</label>
	<Segmented
		label="Show"
		options={STREMIO_FILTERS}
		value={filter}
		onchange={(id) => (filter = id as StremioFilter)}
	/>
	{#if open.length}
		<button
			class="btn btn-quiet btn-sm"
			onclick={() =>
				(picked = open.every((i) => picked.has(i.stremio_id))
					? new Set()
					: new Set(open.map((i) => i.stremio_id)))}
		>
			{open.every((i) => picked.has(i.stremio_id)) ? 'Clear selection' : 'Select all'}
		</button>
	{/if}
</div>

{#if visible.length === 0}
	<p class="empty muted">
		{q
			? 'No titles match.'
			: filter === 'imported'
				? "You aren't following anything from Stremio yet."
				: 'Nothing left to bring in.'}
	</p>
{:else}
	<Rows label="Stremio history">
		{#each visible as i (i.stremio_id)}
			<Row title={i.title} art={i.poster_url} sub={stremioMeta(i)}>
				{#if i.import_error}<p class="err">{i.import_error}</p>{/if}
				{#snippet pill()}
					{#if i.imported}<StatusPill label="Following" tone="ok" />{/if}
				{/snippet}
				{#snippet actions()}
					{#if i.imported}
						<button class="btn btn-quiet btn-sm" disabled={busy} onclick={() => stop(i)}>
							Stop following
						</button>
					{:else}
						<label class="pick">
							<input
								type="checkbox"
								checked={picked.has(i.stremio_id)}
								onchange={() => toggle(i.stremio_id)}
							/><span class="sr-only">Select {i.title}</span>
						</label>
					{/if}
				{/snippet}
			</Row>
		{/each}
	</Rows>
{/if}

{#if picked.size}
	<div class="selbar" role="region" aria-label="Selection">
		<span class="n">{picked.size} selected</span>
		<button class="btn btn-quiet btn-sm" onclick={() => (picked = new Set())}>Clear</button>
		<button class="btn btn-primary btn-sm" disabled={busy} onclick={bringIn}>
			Mark {titles(picked.size)} watched
		</button>
	</div>
{/if}

<style>
	.intro {
		max-width: 68ch;
		margin-bottom: 16px;
	}
	.claim {
		max-width: 68ch;
		margin-bottom: 16px;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		margin-bottom: 16px;
	}
	.search {
		position: relative;
		flex: 1 1 220px;
		max-width: 360px;
		display: flex;
		align-items: center;
	}
	.search :global(svg) {
		position: absolute;
		left: 12px;
		color: var(--text-lo);
		pointer-events: none;
	}
	.search .input {
		padding-left: 38px;
		border-radius: var(--pill);
	}
	.empty {
		padding: 32px 0;
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
	.pick {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		cursor: pointer;
	}
	.pick input {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.selbar {
		position: fixed;
		left: 50%;
		bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		transform: translateX(-50%);
		z-index: var(--z-menu);
		display: flex;
		align-items: center;
		gap: 8px;
		max-width: calc(100vw - 24px);
		padding: 10px 12px 10px 18px;
		border-radius: var(--r4);
		background: var(--elev2);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
	}
	.n {
		font-weight: 650;
		margin-right: auto;
	}
	@media (max-width: 700px) {
		.selbar {
			bottom: calc(76px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
