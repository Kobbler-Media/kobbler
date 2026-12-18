<script lang="ts">
	import type { MigrationPreview } from '#lib/api/settings.js';
	import type { MigrationService } from '#lib/api/types.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { link } from '#lib/shell/link.js';
	import { advanced, SettingRow, Switch } from '@koblibs/ui';
	import {
		FILTERS,
		SERVICES,
		importBadge,
		itemDetail,
		rootsFor,
		searchItems,
		selectableIds,
		summarize,
		summaryLine,
		type FilterId
	} from './migration.js';

	let {
		service,
		preview,
		roots,
		selected = $bindable(),
		mapping = $bindable(),
		wantMissing = $bindable(),
		filters,
		onfilters,
		loading,
		onreload
	}: {
		service: MigrationService;
		preview: MigrationPreview;
		roots: MediaRoot[];
		selected: Set<string>;
		mapping: Record<string, string>;
		wantMissing: boolean;
		filters: FilterId[];
		onfilters: (f: FilterId[]) => void;
		loading: boolean;
		onreload: () => void;
	} = $props();

	let query = $state('');
	const svc = $derived(SERVICES[service]);
	const shown = $derived(searchItems(preview.items, query));
	const summary = $derived(summarize(preview.items, selected));
	const choices = $derived(rootsFor(service, roots));

	function toggle(id: string) {
		const next = new Set(selected);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		selected = next;
	}

	function toggleFilter(f: FilterId) {
		onfilters(filters.includes(f) ? filters.filter((x) => x !== f) : [...filters, f]);
	}

	const wantHelp = $derived(
		!wantMissing
			? 'Missing episodes and movies are not searched for.'
			: summary.willWant
				? `${summary.willWant} selected ${summary.willWant === 1 ? 'title has' : 'titles have'} something missing.`
				: 'Nothing selected is missing anything.'
	);
</script>

<div class="lib">
	<div class="head">
		<p class="muted small" role="status">{summaryLine(summary)}</p>
		<button class="btn btn-quiet btn-sm" disabled={loading} onclick={onreload}>
			{loading ? 'Loading…' : 'Load again'}
		</button>
	</div>

	<div class="picks" role="group" aria-label="Quick picks">
		<span class="muted small">Quick picks</span>
		{#each FILTERS[service] as f (f.id)}
			<button
				type="button"
				class="pick"
				aria-pressed={filters.includes(f.id)}
				onclick={() => toggleFilter(f.id)}
			>
				{f.label}
			</button>
		{/each}
	</div>

	{#if preview.root_folders.length}
		<div class="folders">
			<h4>Where the files are</h4>
			{#if !choices.length}
				<p class="warn small">
					There is no {svc.rootType === 'tv' ? 'TV' : 'movie'} folder in kobbler yet.
					<a href={link('/settings/library')}>Add one under Library</a>, then load again.
				</p>
			{/if}
			{#each preview.root_folders as f (f.path)}
				<SettingRow label={f.path} help="{svc.label} folder" forId="map-{f.path}">
					<select
						id="map-{f.path}"
						class="select"
						value={mapping[f.path] ?? ''}
						onchange={(e) => (mapping = { ...mapping, [f.path]: e.currentTarget.value })}
					>
						<option value="" disabled>Choose a kobbler folder</option>
						{#each choices as r (r.id)}
							<option value={r.id}>{r.name}{advanced.on ? ` (${r.path})` : ''}</option>
						{/each}
					</select>
				</SettingRow>
			{/each}
		</div>
	{/if}

	<SettingRow label="Search for what is missing" help={wantHelp}>
		<Switch
			checked={wantMissing}
			label="Search for what is missing"
			onchange={(v) => (wantMissing = v)}
		/>
	</SettingRow>

	<div class="tools">
		<input
			class="input"
			type="search"
			placeholder="Filter by title or year"
			aria-label="Filter by title or year"
			bind:value={query}
		/>
		<button
			class="btn btn-quiet btn-sm"
			onclick={() => (selected = new Set([...selected, ...selectableIds(shown)]))}
		>
			Select all
		</button>
		<button
			class="btn btn-quiet btn-sm"
			onclick={() =>
				(selected = new Set([...selected].filter((id) => !shown.some((i) => i.tmdb_id === id))))}
		>
			Select none
		</button>
	</div>

	<ul class="items">
		{#each shown as item (item.source_id)}
			{@const badge = importBadge(item)}
			<li>
				<label class="item" class:off={!item.tmdb_id}>
					<input
						type="checkbox"
						checked={!!item.tmdb_id && selected.has(item.tmdb_id)}
						disabled={!item.tmdb_id}
						onchange={() => item.tmdb_id && toggle(item.tmdb_id)}
					/>
					<span class="text">
						<span class="title">{item.title}</span>
						<span class="detail">
							{itemDetail(service, item)}{advanced.on && item.tmdb_id
								? ` · TMDB ${item.tmdb_id}`
								: ''}
						</span>
					</span>
					<span class="badge {badge.tone}">{badge.label}</span>
				</label>
			</li>
		{:else}
			<li class="empty-row muted">
				{query ? 'Nothing matches that filter.' : `No ${svc.things} in ${svc.label}.`}
			</li>
		{/each}
	</ul>
</div>

<style>
	.lib {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.head,
	.tools {
		display: flex;
		align-items: center;
		gap: 8px 12px;
		flex-wrap: wrap;
	}
	.head p {
		flex: 1;
		min-width: 200px;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.picks {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.pick {
		min-height: 36px;
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.pick[aria-pressed='true'] {
		background: color-mix(in srgb, var(--action) 22%, transparent);
		border-color: var(--action);
		color: var(--text-hi);
	}
	h4 {
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.folders :global(.label) {
		overflow-wrap: anywhere;
		font-family: ui-monospace, monospace;
		font-weight: 500;
	}
	.select {
		width: min(320px, 100%);
	}
	.warn {
		color: var(--warn);
	}
	.warn a {
		text-decoration: underline;
	}
	.tools .input {
		flex: 1;
		min-width: 180px;
	}
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: min(60vh, 560px);
		overflow-y: auto;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
	}
	.items li + li {
		border-top: 1px solid var(--line-soft);
	}
	.item {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 52px;
		padding: 6px 12px;
		cursor: pointer;
	}
	.item.off {
		cursor: default;
		opacity: 0.6;
	}
	.item input {
		flex: none;
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.title {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.detail {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.badge {
		flex: none;
		font-size: var(--fs-xs);
		font-weight: 600;
		padding: 3px 10px;
		border-radius: var(--pill);
		background: var(--elev2);
		color: var(--text-lo);
	}
	.badge.ok {
		color: var(--ok);
	}
	.badge.warn {
		color: var(--warn);
	}
	.empty-row {
		padding: 24px 12px;
		text-align: center;
	}
	@media (max-width: 600px) {
		.select {
			width: 100%;
		}
	}
</style>
