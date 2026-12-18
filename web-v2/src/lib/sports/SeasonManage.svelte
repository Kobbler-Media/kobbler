<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { TvSeason } from '#lib/api/types.js';
	import { ManageCard, toasts } from '@koblibs/ui';
	import { SEASON_AUTO_WANT, unwantMessage } from './sports.js';

	let { season }: { season: TvSeason } = $props();

	let busy = $state('');
	let title = $state('');
	let description = $state('');
	let airDate = $state('');
	let special = $state(false);
	let evTitle = $state('');
	let evDate = $state('');
	let evRuntime = $state<number | null>(null);

	$effect(() => {
		void season.id;
		title = season.title ?? '';
		description = season.description ?? '';
		airDate = season.air_date?.slice(0, 10) ?? '';
		special = season.is_special;
	});

	const nextOrder = $derived(Math.max(0, ...season.episodes.map((e) => e.episode_sort_order)) + 1);

	async function act(key: string, fn: () => Promise<string | void>, done: string) {
		busy = key;
		try {
			const msg = await fn();
			toasts.show(msg || done);
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = '';
		}
	}
</script>

<div class="grid">
	<ManageCard title="Acquisition">
		<label class="row">
			<span class="muted small">Add to Wanted automatically</span>
			<select
				class="select"
				value={season.auto_want_mode || 'inherit'}
				disabled={!!busy}
				onchange={(e) =>
					act(
						'auto',
						() => api.setSportsSeasonAutoWant(season.id, e.currentTarget.value),
						'Automatic wanting updated'
					)}
			>
				{#each SEASON_AUTO_WANT as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
			</select>
		</label>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act('want', () => api.wantSportsSeason(season.id), 'Added the season to Wanted')}
			>
				Want every missing event
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act(
						'unwant',
						async () => unwantMessage(await api.unwantSportsSeason(season.id), 'season'),
						''
					)}
			>
				Remove all from Wanted
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Details">
		<label class="col">
			<span class="muted small">Title</span><input class="input" bind:value={title} />
		</label>
		<label class="col">
			<span class="muted small">Starts</span><input
				class="input"
				type="date"
				bind:value={airDate}
			/>
		</label>
		<label class="col">
			<span class="muted small">Description</span><textarea
				class="input"
				rows="3"
				bind:value={description}></textarea>
		</label>
		<label class="row">
			<span class="muted small">Special season</span><input
				type="checkbox"
				class="switch"
				bind:checked={special}
			/>
		</label>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act(
						'details',
						() =>
							api.updateSportsSeason(season.id, {
								title: title.trim() || null,
								description: description.trim() || null,
								air_date: airDate || null,
								is_special: special
							}),
						'Season saved'
					)}
			>
				Save season
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Add an event">
		<label class="col">
			<span class="muted small">Name</span><input
				class="input"
				placeholder="Monaco Grand Prix"
				bind:value={evTitle}
			/>
		</label>
		<div class="pair">
			<label class="col">
				<span class="muted small">Date</span><input class="input" type="date" bind:value={evDate} />
			</label>
			<label class="col">
				<span class="muted small">Minutes</span><input
					class="input"
					type="number"
					min="0"
					bind:value={evRuntime}
				/>
			</label>
		</div>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || !evTitle.trim()}
				onclick={() =>
					act(
						'event',
						async () => {
							await api.createSportsEvent(season.id, {
								episode_identifier: evTitle.trim(),
								episode_sort_order: nextOrder,
								title: evTitle.trim(),
								air_date: evDate || undefined,
								runtime: evRuntime ?? undefined
							});
							evTitle = '';
							evDate = '';
							evRuntime = null;
						},
						'Event added'
					)}
			>
				Add event
			</button>
		</div>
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
	.row .select {
		width: auto;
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
