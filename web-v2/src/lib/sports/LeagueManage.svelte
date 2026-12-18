<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvShow } from '#lib/api/types.js';
	import { ManageCard, toasts } from '@koblibs/ui';
	import { AUTO_WANT, aliasesText, unwantMessage, withSearchSettings } from './sports.js';

	let { league }: { league: TvShow } = $props();

	let busy = $state('');
	let searchTitle = $state('');
	let aliases = $state('');
	let title = $state('');
	let network = $state('');
	let status = $state('');
	let description = $state('');
	let seasonId = $state('');
	let seasonOrder = $state<number | null>(null);
	let seasonTitle = $state('');

	$effect(() => {
		void league.id;
		const meta = league.sport_metadata ?? {};
		searchTitle = typeof meta.search_title === 'string' ? meta.search_title : '';
		aliases = aliasesText(meta);
		title = league.title;
		network = league.network ?? '';
		status = league.status ?? '';
		description = league.description ?? '';
	});

	async function act(key: string, fn: () => Promise<unknown>, done: string | (() => string)) {
		busy = key;
		try {
			await fn();
			toasts.show(typeof done === 'string' ? done : done());
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = '';
		}
	}

	let unwanted = '';
</script>

<div class="grid">
	<ManageCard title="Want this league">
		<select
			class="select"
			aria-label="Want this league"
			value={league.auto_want_mode || 'none'}
			disabled={!!busy}
			onchange={(e) =>
				act('mode', () => api.setSportsLeagueAutoWant(league.id, e.currentTarget.value), 'Saved')}
		>
			{#each AUTO_WANT as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
		</select>
	</ManageCard>

	<ManageCard title="Acquisition">
		<p class="muted small">
			{league.wanted_event_count ?? 0} wanted · {league.in_library_event_count ?? 0} of {league.event_count ??
				0} events in your library
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act(
						'want',
						() => api.wantAllMissingSports(league.id),
						'Added every missing event to Wanted'
					)}
			>
				Want every missing event
			</button>
			{#if (league.wanted_event_count ?? 0) > 0}
				<button
					class="btn btn-quiet btn-sm"
					disabled={!!busy}
					onclick={() =>
						act(
							'unwant',
							async () =>
								(unwanted = unwantMessage(await api.unwantAllSports(league.id), 'league')),
							() => unwanted
						)}
				>
					Remove all from Wanted
				</button>
			{/if}
		</div>
	</ManageCard>

	<ManageCard title="Release search">
		<label class="col">
			<span class="muted small">Search with this name instead</span><input
				class="input"
				placeholder={league.title}
				bind:value={searchTitle}
			/>
		</label>
		<label class="col">
			<span class="muted small">Location aliases, one From=To per line</span><textarea
				class="input"
				rows="3"
				placeholder="United States=USA"
				bind:value={aliases}></textarea>
		</label>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act(
						'meta',
						() =>
							api.updateSportsLeague(league.id, {
								sport_metadata: withSearchSettings(league.sport_metadata, searchTitle, aliases)
							}),
						'Search settings saved'
					)}
			>
				Save
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Details">
		<label class="col">
			<span class="muted small">Name</span><input class="input" bind:value={title} />
		</label>
		<div class="pair">
			<label class="col">
				<span class="muted small">Network</span><input class="input" bind:value={network} />
			</label>
			<label class="col">
				<span class="muted small">Status</span>
				<select class="select" bind:value={status}>
					<option value="">Unknown</option>
					<option value="continuing">Continuing</option>
					<option value="ended">Ended</option>
				</select>
			</label>
		</div>
		<label class="col">
			<span class="muted small">Description</span><textarea
				class="input"
				rows="3"
				bind:value={description}></textarea>
		</label>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !title.trim()}
				onclick={() =>
					act(
						'details',
						() =>
							api.updateSportsLeague(league.id, {
								title: title.trim(),
								network: network.trim() || null,
								status: status || null,
								description: description.trim() || null
							}),
						'Details saved'
					)}
			>
				Save details
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act(
						'refresh',
						() => api.refreshSportsMetadata(league.id),
						'Refreshing seasons and events'
					)}
			>
				Refresh from the metadata provider
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Add a season">
		<div class="pair">
			<label class="col">
				<span class="muted small">Identifier</span><input
					class="input"
					placeholder="2027"
					bind:value={seasonId}
				/>
			</label>
			<label class="col">
				<span class="muted small">Order</span><input
					class="input"
					type="number"
					placeholder="2027"
					bind:value={seasonOrder}
				/>
			</label>
		</div>
		<label class="col">
			<span class="muted small">Title (optional)</span><input
				class="input"
				bind:value={seasonTitle}
			/>
		</label>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !seasonId.trim() || seasonOrder == null}
				onclick={() =>
					act(
						'season',
						async () => {
							await api.createSportsSeason(league.id, {
								season_identifier: seasonId.trim(),
								season_sort_order: seasonOrder ?? 0,
								title: seasonTitle.trim() || undefined
							});
							seasonId = '';
							seasonOrder = null;
							seasonTitle = '';
						},
						'Season added'
					)}
			>
				Add season
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Advanced">
		<label class="row">
			<span class="muted small">Don't refresh metadata</span>
			<input
				type="checkbox"
				class="switch"
				checked={!!league.refresh_paused}
				disabled={!!busy}
				onchange={(e) => {
					const paused = e.currentTarget.checked;
					void act(
						'paused',
						() => api.updateTvShow(league.id, { refresh_paused: paused }),
						paused ? 'Metadata stays as it is' : 'Metadata refreshes again'
					);
				}}
			/>
		</label>
	</ManageCard>
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
		gap: 16px;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 44px;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex: 1;
	}
	.pair {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.switch {
		width: 22px;
		height: 22px;
	}
</style>
