<script lang="ts">
	import TopicPage from '#lib/settings/TopicPage.svelte';
	import Check from '@lucide/svelte/icons/check';
	import { refreshDiscover, type WatchProviderInfo } from '#lib/api/discover.js';
	import { serverConfig } from '#lib/settings/config.svelte.js';
	import Fields from '#lib/settings/Fields.svelte';
	import { toasts, ActionRow } from '@koblibs/ui';
	import {
		filterServices,
		sameSelection,
		servicesToSave,
		watchError,
		type Service
	} from './services.js';

	let {
		watch
	}: {
		watch: { providers: WatchProviderInfo[] | null; region: string; error: string };
	} = $props();

	const saved = $derived<Service[]>(serverConfig.value.discover_streaming_services ?? []);
	let edits = $state<Set<number> | null>(null);
	let query = $state('');
	let saving = $state(false);

	const selected = $derived(edits ?? new Set(saved.map((s) => s.id)));
	const available = $derived(watch.providers ?? []);
	// Saved services this country's list does not offer stay visible so they can be unticked.
	const elsewhere = $derived(saved.filter((s) => !available.some((p) => p.provider_id === s.id)));
	const shown = $derived(
		filterServices(
			[
				...available,
				...elsewhere.map((s) => ({ provider_id: s.id, provider_name: s.name, logo_url: null }))
			],
			query
		)
	);
	const dirty = $derived(!sameSelection(saved, selected));

	function toggle(id: number) {
		const next = new Set(selected);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		edits = next;
	}

	async function save() {
		saving = true;
		try {
			await serverConfig.save({
				discover_streaming_services: servicesToSave(available, saved, selected)
			});
			edits = null;
			toasts.show('Streaming services saved');
		} catch (e) {
			toasts.error('Could not save streaming services', e);
			saving = false;
			return;
		}
		try {
			await refreshDiscover();
			toasts.show('Home is refreshing with your services');
		} catch (e) {
			toasts.error('Saved, but Home could not refresh', e);
		} finally {
			saving = false;
		}
	}
</script>

{#snippet saveBar()}
	<span class="muted small">{selected.size} selected</span>
	<button class="btn btn-quiet btn-sm" disabled={saving} onclick={() => (edits = null)}>
		Reset
	</button>
	<button class="btn btn-primary btn-sm" disabled={saving} onclick={save}>
		{saving ? 'Saving…' : 'Save'}
	</button>
{/snippet}

<TopicPage id="discoverServices" footer={dirty ? saveBar : undefined}>
	<Fields id="discoverServices" />
	{#if watch.error}
		<p class="notice" role="status">{watchError(watch.error)}</p>
	{:else}
		<div class="tools">
			<input
				class="input filter"
				type="search"
				placeholder="Filter services"
				aria-label="Filter services"
				bind:value={query}
			/>
			<button
				class="btn btn-quiet btn-sm"
				onclick={() => (edits = new Set([...selected, ...shown.map((p) => p.provider_id)]))}
				disabled={!shown.length}
			>
				Select {query.trim() ? 'shown' : 'all'}
			</button>
			<button
				class="btn btn-quiet btn-sm"
				onclick={() => (edits = new Set())}
				disabled={!selected.size}
			>
				Clear
			</button>
		</div>
		{#if !available.length}
			<p class="muted none">
				TMDB lists no services for {watch.region}. Try another country above.
			</p>
		{:else if !shown.length}
			<p class="muted none">No services match "{query}".</p>
		{/if}
		<ul class="grid">
			{#each shown as p (p.provider_id)}
				{const on = $derived(selected.has(p.provider_id))}
				{const away = $derived(!available.some((a) => a.provider_id === p.provider_id))}
				<li>
					<button class={['svc', { on }]} aria-pressed={on} onclick={() => toggle(p.provider_id)}>
						{#if p.logo_url}<img src={p.logo_url} alt="" loading="lazy" />{:else}<span
								class="ph"
								aria-hidden="true"
							>
								{p.provider_name.charAt(0)}
							</span>{/if}
						<span class="name">
							{p.provider_name}{#if away}<span class="away">
									Not offered in {watch.region}
								</span>{/if}
						</span>
						{#if on}<Check size={18} />{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<ActionRow
		label="Refresh trends"
		help="Fetches the lists on Home again now instead of waiting for the next scheduled refresh."
		button="Refresh"
		run={async () => {
			await refreshDiscover();
			return 'Home is refreshing in the background.';
		}}
	/>
</TopicPage>

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-bottom: 12px;
	}
	.filter {
		flex: 1 1 200px;
		min-width: 0;
	}
	.grid {
		list-style: none;
		margin: 0 0 8px;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: 8px;
	}
	.svc {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 52px;
		padding: 6px 12px 6px 6px;
		border-radius: var(--r2);
		border: 1px solid var(--line-soft);
		background: var(--elev2);
		text-align: left;
		color: var(--text-md);
	}
	.svc.on {
		border-color: var(--action);
		color: var(--text-hi);
		background: color-mix(in srgb, var(--action) 14%, var(--elev2));
	}
	.svc :global(svg) {
		flex: none;
		color: var(--action);
	}
	img,
	.ph {
		flex: none;
		width: 38px;
		height: 38px;
		border-radius: var(--r1);
	}
	.ph {
		display: grid;
		place-items: center;
		background: var(--elev3);
		font-weight: 700;
	}
	.name {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.away {
		font-size: var(--fs-xs);
		color: var(--warn);
	}
	.notice {
		padding: 12px 0;
		color: var(--text-md);
	}
	.none {
		padding: 8px 0 12px;
	}
	.small {
		font-size: var(--fs-sm);
		margin-right: auto;
	}
</style>
