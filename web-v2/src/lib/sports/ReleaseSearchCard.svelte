<script lang="ts">
	import { ManageCard } from '@koblibs/ui';
	import { updateSportsLeague } from '#lib/api/index.js';
	import type { TvShow } from '#lib/api/types.js';
	import { act } from '#lib/tv/act.js';
	import { aliasesText, withSearchSettings } from './searchSettings.js';

	let { league }: { league: TvShow } = $props();

	const stored = $derived(league.sport_metadata?.search_title);
	let name = $derived(typeof stored === 'string' ? stored : '');
	let aliases = $derived(aliasesText(league.sport_metadata));
	let busy = $state(false);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		await act(
			() =>
				updateSportsLeague(league.id, {
					sport_metadata: withSearchSettings(league.sport_metadata, name, aliases)
				}),
			'Search settings saved',
			'Could not save the search settings'
		);
		busy = false;
	}
</script>

<ManageCard title="Release search">
	<form onsubmit={save}>
		<label>
			<span class="muted">Search with this name instead</span>
			<input class="input" placeholder={league.title} bind:value={name} />
		</label>
		<label>
			<span class="muted">Places that go by another name, one to a line</span>
			<textarea class="input" rows="3" placeholder="United States=USA" bind:value={aliases}
			></textarea>
		</label>
		<button class="btn btn-quiet btn-sm" disabled={busy}>Save</button>
	</form>
</ManageCard>

<style>
	form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}
	label {
		display: grid;
		gap: 6px;
		width: 100%;
	}
	span {
		font-size: var(--fs-sm);
	}
</style>
