<script lang="ts">
	import { serverConfig } from '#lib/settings/config.svelte.js';
	import TopicPage from '#lib/settings/TopicPage.svelte';
	import { ApiError } from '#lib/api/client.js';
	import {
		importMigration,
		previewMigration,
		type MigrationImportResult,
		type MigrationPreview
	} from '#lib/api/settings.js';
	import type { MigrationService } from '#lib/api/types.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { toasts, errorText } from '@koblibs/ui';
	import MigrationConnect from './MigrationConnect.svelte';
	import MigrationLibrary from './MigrationLibrary.svelte';
	import MigrationResult from './MigrationResult.svelte';
	import {
		DEFAULT_FILTERS,
		SERVICES,
		autoSelect,
		mergeResults,
		unmapped,
		withSuggestions,
		type FilterId
	} from './migration.js';

	let { roots }: { roots: MediaRoot[] } = $props();
	const config = $derived(serverConfig.value);

	const ALL: MigrationService[] = ['sonarr', 'radarr'];

	let ready = $state<Record<MigrationService, boolean>>({ sonarr: false, radarr: false });
	let active = $state<MigrationService>('sonarr');
	let previews = $state<Record<MigrationService, MigrationPreview | null>>({
		sonarr: null,
		radarr: null
	});
	let selected = $state<Record<MigrationService, Set<string>>>({
		sonarr: new Set(),
		radarr: new Set()
	});
	let filters = $state<Record<MigrationService, FilterId[]>>({
		sonarr: [...DEFAULT_FILTERS.sonarr],
		radarr: [...DEFAULT_FILTERS.radarr]
	});
	let mapping = $state<Record<string, string>>({});
	let wantMissing = $state(true);
	let loading = $state(false);
	let loadError = $state('');
	let importing = $state(false);
	let importError = $state('');
	let result = $state<{ res: MigrationImportResult; wantMissing: boolean; shows: boolean } | null>(
		null
	);

	const connected = $derived(ALL.filter((s) => ready[s]));
	$effect(() => {
		if (connected.length && !connected.includes(active)) active = connected[0];
	});

	const withSelection = $derived(ALL.filter((s) => previews[s] && selected[s].size > 0));
	const total = $derived(withSelection.reduce((n, s) => n + selected[s].size, 0));
	const missingFolders = $derived(
		withSelection.flatMap((s) => unmapped(previews[s]!.root_folders, mapping))
	);

	async function load(service: MigrationService) {
		loading = true;
		loadError = '';
		try {
			const p = await previewMigration(service);
			previews[service] = p;
			selected[service] = autoSelect(service, p.items, filters[service]);
			mapping = withSuggestions(mapping, p.root_folders);
		} catch (e) {
			loadError = errorText(e, 'Could not load the library.');
		} finally {
			loading = false;
		}
	}

	function setFilters(service: MigrationService, next: FilterId[]) {
		filters[service] = next;
		const p = previews[service];
		if (p) selected[service] = autoSelect(service, p.items, next);
	}

	async function runImport() {
		importing = true;
		importError = '';
		result = null;
		const done: MigrationImportResult[] = [];
		const services = [...withSelection];
		try {
			for (const service of services) {
				done.push(
					await importMigration({
						service,
						tmdb_ids: [...selected[service]],
						root_mapping: mapping,
						want_missing: wantMissing
					})
				);
				// Statuses in this preview are stale now; the next load shows them as in the library.
				previews[service] = null;
				selected[service] = new Set();
			}
			toasts.show('Import finished');
		} catch (e) {
			if (e instanceof ApiError && e.status < 500) importError = e.message;
			else toasts.error('Could not import', e);
		} finally {
			if (done.length)
				result = {
					res: mergeResults(done),
					wantMissing,
					shows: services.slice(0, done.length).includes('sonarr')
				};
			importing = false;
		}
	}
</script>

<TopicPage id="migration">
	{#each ALL as service (service)}
		<MigrationConnect
			{service}
			savedUrl={(service === 'sonarr' ? config.sonarr_url : config.radarr_url) ?? ''}
			savedKey={(service === 'sonarr' ? config.sonarr_api_key : config.radarr_api_key) ?? ''}
			onready={(v) => (ready[service] = v)}
		/>
	{/each}

	{#if connected.length}
		<div class="step">
			<h3>Choose what to import</h3>
			{#if connected.length > 1}
				<div class="seg" role="group" aria-label="Service">
					{#each connected as s (s)}
						<button
							type="button"
							class="chip"
							aria-pressed={active === s}
							onclick={() => (active = s)}
						>
							{SERVICES[s].label}{#if selected[s].size}<span class="count">
									{selected[s].size}
								</span>{/if}
						</button>
					{/each}
				</div>
			{/if}
			{#key active}
				{const p = $derived(previews[active])}
				{#if !p}
					<div class="load">
						<p class="muted">
							Load your {SERVICES[active].things} from {SERVICES[active].label} to see what can be imported.
						</p>
						<button class="btn btn-primary btn-sm" disabled={loading} onclick={() => load(active)}>
							{loading ? 'Loading…' : `Load ${SERVICES[active].things}`}
						</button>
						{#if loadError}<p class="err" role="alert">{loadError}</p>{/if}
					</div>
				{:else}
					<MigrationLibrary
						service={active}
						preview={p}
						{roots}
						bind:selected={selected[active]}
						bind:mapping
						bind:wantMissing
						filters={filters[active]}
						onfilters={(f) => setFilters(active, f)}
						{loading}
						onreload={() => load(active)}
					/>
				{/if}
			{/key}

			{#if ALL.some((s) => previews[s])}
				<div class="go">
					<button
						class="btn btn-primary"
						disabled={!total || missingFolders.length > 0 || importing}
						onclick={runImport}
					>
						{importing ? 'Importing…' : `Import ${total} ${total === 1 ? 'title' : 'titles'}`}
					</button>
					{#if missingFolders.length}<p class="warn">
							Choose a kobbler folder for every source folder first.
						</p>{/if}
					{#if importError}<p class="err" role="alert">{importError}</p>{/if}
				</div>
			{/if}
		</div>
	{/if}

	{#if result}
		<MigrationResult
			result={result.res}
			wantMissing={result.wantMissing}
			shows={result.shows}
			onclose={() => (result = null)}
		/>
	{/if}
</TopicPage>

<style>
	.step {
		margin-top: 16px;
		padding-top: 16px;
		border-top: 1px solid var(--line-soft);
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	h3 {
		font-size: var(--fs-md);
	}
	.seg {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--hit);
		padding: 0 16px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		color: var(--text-md);
		font-weight: 600;
	}
	.chip[aria-pressed='true'] {
		background: var(--action);
		border-color: var(--action);
		color: var(--on-action);
	}
	.count {
		font-size: var(--fs-xs);
		padding: 2px 8px;
		border-radius: var(--pill);
		background: color-mix(in srgb, currentColor 18%, transparent);
	}
	.load {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
	}
	.go {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.warn {
		color: var(--warn);
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
