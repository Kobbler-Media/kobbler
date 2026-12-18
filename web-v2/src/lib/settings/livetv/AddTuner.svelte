<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { addLivetvTuner, discoverLivetvTuners } from '#lib/api/livetv.js';
	import type { LivetvDiscoveredTuner } from '#lib/api/types.js';
	import { toasts, advanced, SettingRow } from '@koblibs/ui';
	import { addErrorText, candidateMeta, candidateName, discoverySummary } from './tuners.js';

	let searching = $state(false);
	let found = $state<LivetvDiscoveredTuner[] | null>(null);
	let adding = $state<string | null>(null);
	let url = $state('');
	let urlError = $state('');

	async function discover() {
		searching = true;
		try {
			found = (await discoverLivetvTuners()).candidates ?? [];
		} catch (e) {
			found = null;
			toasts.error('Could not search for tuners', e);
		} finally {
			searching = false;
		}
	}

	async function add(baseUrl: string, fromBox: boolean) {
		adding = baseUrl;
		urlError = '';
		try {
			const t = await addLivetvTuner(baseUrl.trim());
			await invalidateAll();
			found =
				found?.map((c) => (c.base_url === baseUrl ? { ...c, already_added: true } : c)) ?? null;
			if (fromBox) url = '';
			toasts.show(`Added ${t.friendly_name}. Scanning its channels.`);
		} catch (e) {
			if (fromBox && e instanceof ApiError && e.status === 400)
				urlError = addErrorText(e.message, advanced.on);
			else toasts.error('Could not add the tuner', e);
		} finally {
			adding = null;
		}
	}
</script>

<SettingRow
	label="Find tuners"
	help="Looks for HDHomeRun tuners on the same network as the server."
>
	<button class="btn btn-quiet btn-sm" disabled={searching} onclick={discover}>
		{searching ? 'Searching…' : 'Find tuners'}
	</button>
</SettingRow>
{#if found}
	<p class="note" role="status">{discoverySummary(found)}</p>
	{#each found as c (c.device_id)}
		<SettingRow label={candidateName(c)} help={candidateMeta(c)}>
			{#if !c.already_added}
				<button
					class="btn btn-primary btn-sm"
					disabled={adding !== null}
					onclick={() => add(c.base_url, false)}
				>
					{adding === c.base_url ? 'Adding…' : 'Add'}
				</button>
			{/if}
		</SettingRow>
	{/each}
{/if}

<SettingRow
	label="Add by address"
	help="For a tuner on another network, or one that search did not find."
	error={urlError}
	forId="livetv-tuner-url"
>
	<form
		class="by-url"
		onsubmit={(e) => {
			e.preventDefault();
			if (url.trim()) void add(url, true);
		}}
	>
		<input
			id="livetv-tuner-url"
			class="input"
			type="url"
			inputmode="url"
			autocomplete="off"
			spellcheck="false"
			placeholder="http://192.168.1.20"
			bind:value={url}
			oninput={() => (urlError = '')}
		/>
		<button class="btn btn-quiet btn-sm" type="submit" disabled={adding !== null || !url.trim()}>
			{adding === url && url ? 'Adding…' : 'Add'}
		</button>
	</form>
</SettingRow>

<style>
	.note {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		padding: 0 0 8px;
	}
	.by-url {
		display: flex;
		gap: 8px;
		width: min(340px, 100%);
	}
	.by-url .input {
		flex: 1;
		min-width: 0;
	}
</style>
