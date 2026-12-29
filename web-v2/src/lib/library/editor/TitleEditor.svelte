<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { Modal, Tabs, toasts, errorText } from '@koblibs/ui';
	import Link2 from '@lucide/svelte/icons/link-2';
	import Art from '#lib/ui/Art.svelte';
	import { castInput, castRows, crewInput, crewRows } from '../castEdit.js';
	import type { EditorTab, Match, TitleAdapter } from './adapter.js';
	import { plural } from './adapter.js';
	import FieldGrid from './FieldGrid.svelte';
	import CreditsEditor from './CreditsEditor.svelte';
	import ArtTab from './ArtTab.svelte';
	import SourcesTab from './SourcesTab.svelte';
	import { COMBINE, CURRENT, changedKeys, type FieldSpec, type Values } from './sources.js';

	let {
		adapter,
		start = 'details',
		onClose
	}: { adapter: TitleAdapter; start?: EditorTab; onClose: () => void } = $props();

	let tab = $state<string>(untrack(() => start));
	let reviewed = $state(false);
	$effect(() => {
		if (tab === 'sources' && !loading) reviewed = true;
	});

	const original: Values = untrack(() => ({ ...adapter.form }));
	let form = $state<Values>(untrack(() => ({ ...adapter.form })));
	let castList = $state(untrack(() => castRows(adapter.credits?.cast)));
	let crewList = $state(untrack(() => crewRows(adapter.credits?.crew)));
	const creditsBefore = untrack(() => JSON.stringify([castInput(castList), crewInput(crewList)]));
	let credits = $state<string>(CURRENT);

	let matches = $state<Match[]>([]);
	let ticked = $state<string[]>([]);
	let loading = $state(untrack(() => !adapter.handOnly));
	let failed = $state<string[]>([]);
	let missing = $state<string[]>([]);
	let asked = $state(0);
	let findError = $state('');
	let busy = $state(false);
	let error = $state('');

	const tabs = $derived([
		{ id: 'details', label: 'Details' },
		...(adapter.credits || adapter.peopleFields
			? [{ id: 'people', label: adapter.credits ? 'Cast and crew' : 'Authors' }]
			: []),
		{ id: 'art', label: 'Art' },
		...(adapter.handOnly ? [] : [{ id: 'sources', label: 'Fill from sources' }])
	]);

	// Every editable key, so typed edits count as changes as well as picks from a source.
	const specs = $derived<FieldSpec[]>([
		...adapter.fields.map(
			(f) =>
				({
					key: f.key,
					label: f.label,
					kind: f.input === 'chips' || f.input === 'titles' ? 'list' : 'text'
				}) as FieldSpec
		),
		...(adapter.peopleFields ?? []).map(
			(f) =>
				({ key: f.key, label: f.label, kind: f.input === 'chips' ? 'list' : 'text' }) as FieldSpec
		),
		...adapter.art.map((a) => ({ key: a.key, label: a.label, kind: 'art' }) as FieldSpec)
	]);
	const peopleEdited = $derived(
		!!adapter.credits &&
			JSON.stringify([castInput(castList), crewInput(crewList)]) !== creditsBefore
	);
	const changes = $derived(
		changedKeys(specs, form, original).length + (credits !== CURRENT || peopleEdited ? 1 : 0)
	);
	const used = $derived(matches.filter((m) => ticked.includes(m.provider)));
	const linkedText = $derived.by(() => {
		if (!adapter.linked) return '';
		const now = [...new Set([...adapter.linked, ...used.map((m) => m.label)])];
		return now.length ? `Linked to ${now.join(', ')}` : 'Not linked to any source';
	});
	const titleNeeded = untrack(() => adapter.fields.some((f) => f.key === 'title' && f.required));
	const poster = $derived((form[adapter.art[0]?.key] as string | null) ?? adapter.poster);

	$effect(() => {
		untrack(() => {
			if (!adapter.handOnly) void find();
		});
	});

	async function find() {
		try {
			const out = await adapter.find();
			matches = out.matches;
			ticked = out.matches.map((m) => m.provider);
			failed = out.failed;
			missing = out.missing;
			asked = out.asked;
		} catch (e) {
			findError = errorText(e, 'Could not ask the metadata sources.');
		} finally {
			loading = false;
		}
	}

	async function save() {
		if (titleNeeded && !String(form.title ?? '').trim()) {
			tab = 'details';
			error = `The ${adapter.noun} needs a title.`;
			return;
		}
		busy = true;
		error = '';
		try {
			await adapter.save({ form, original, linked: used, reviewed });
			const c = adapter.credits;
			if (c && credits !== CURRENT) {
				const from =
					credits === COMBINE
						? used.filter((m) => m.credits)
						: used.filter((m) => m.provider === credits);
				for (const m of from) await c.importFrom(m, credits === COMBINE ? 'combine' : 'replace');
			} else if (c && peopleEdited) {
				await Promise.all([c.saveCast(castInput(castList)), c.saveCrew(crewInput(crewList))]);
			}
			toasts.show(changes ? `Saved ${plural(changes, 'change')} to ${adapter.title}` : 'Saved');
			onClose();
			await invalidateAll();
		} catch (e) {
			error = errorText(e, 'Could not save the changes.');
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="Edit {adapter.title}" {onClose} width="1180px" sheet canClose={() => !busy}>
	<div class="head">
		<span class="poster" style:aspect-ratio={adapter.posterRatio}>
			<Art src={poster} ratio={adapter.posterRatio} seed={adapter.title} alt="" />
		</span>
		<div class="what">
			<span class="sub">{adapter.sub}</span>
			{#if linkedText}<span class="linked">
					<Link2 size={14} aria-hidden="true" />{linkedText}
				</span>{/if}
		</div>
	</div>
	<div class="tabs"><Tabs {tabs} bind:value={tab} label="Edit sections" /></div>

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'details'}
			<div class="details">
				<div class="cover">
					<span class="big" style:aspect-ratio={adapter.posterRatio}>
						<Art src={poster} ratio={adapter.posterRatio} seed={adapter.title} alt="" />
					</span>
					<button type="button" class="btn btn-quiet btn-sm" onclick={() => (tab = 'art')}>
						Change art
					</button>
				</div>
				<FieldGrid fields={adapter.fields} bind:form genres={adapter.genres} />
			</div>
		{:else if tab === 'people'}
			{#if adapter.credits}
				{#if credits !== CURRENT}
					<p class="banner">
						When you save, the cast and crew come from {credits === COMBINE
							? 'every ticked source, added to yours'
							: (matches.find((m) => m.provider === credits)?.label ?? 'the source you picked')}.
						<button type="button" class="btn btn-ghost btn-sm" onclick={() => (credits = CURRENT)}>
							Keep yours
						</button>
					</p>
				{:else}
					<CreditsEditor bind:castList bind:crewList />
				{/if}
			{:else}
				<FieldGrid fields={adapter.peopleFields ?? []} bind:form genres={adapter.genres} />
			{/if}
		{:else if tab === 'art'}
			<ArtTab slots={adapter.art} matches={used} bind:form {loading} />
		{:else}
			<SourcesTab
				{adapter}
				bind:matches
				bind:ticked
				bind:form
				bind:credits
				{original}
				{loading}
				{failed}
				{missing}
				{asked}
				error={findError}
			/>
		{/if}
	</div>
	{#if error}<p class="err" role="alert">{error}</p>{/if}

	{#snippet footer()}
		<span class="status">
			{changes ? `${plural(changes, 'field')} will change` : 'No changes yet'}{#if linkedText}<span
					class="also"
				>
					{` · ${linkedText}`}
				</span>{/if}
		</span>
		<button type="button" class="btn btn-quiet" onclick={onClose} disabled={busy}>Cancel</button>
		<button type="button" class="btn btn-primary" onclick={save} disabled={busy}>
			{busy ? 'Saving…' : 'Save changes'}
		</button>
	{/snippet}
</Modal>

<style>
	.head {
		display: flex;
		gap: 14px;
		align-items: center;
		padding: 4px 0 8px;
	}
	.poster {
		flex: none;
		width: 44px;
		border-radius: var(--r1);
		overflow: hidden;
		background: var(--elev2);
	}
	.what {
		display: flex;
		gap: 6px 12px;
		align-items: center;
		flex-wrap: wrap;
		min-width: 0;
	}
	.sub {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.linked {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		height: 28px;
		padding: 0 10px;
		border-radius: var(--pill);
		background: var(--elev2);
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.tabs {
		--gutter: 0px;
		margin: 0 calc(-1 * var(--modal-pad, 20px));
		padding: 0 var(--modal-pad, 20px);
		position: sticky;
		top: 0;
		z-index: 2;
		background: var(--card);
	}
	.panel {
		padding: 20px 0 8px;
	}
	/* Keeps the sheet from jumping in height as tabs switch. */
	@media (min-width: 700px) {
		.panel {
			min-height: min(560px, 58vh);
		}
	}
	.details {
		display: flex;
		gap: 28px;
		align-items: flex-start;
	}
	.cover {
		flex: 0 0 200px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.big {
		display: block;
		border-radius: var(--r3);
		overflow: hidden;
		background: var(--elev2);
	}
	.details > :global(.grid) {
		flex: 1;
	}
	.banner {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		padding: 14px 16px;
		border-radius: var(--r3);
		background: var(--elev1);
		color: var(--text-md);
		margin: 0;
	}
	.err {
		color: var(--err);
		margin: 0;
	}
	.status {
		margin-right: auto;
		align-self: center;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	@media (max-width: 699px) {
		.details {
			flex-direction: column;
		}
		.cover {
			flex: none;
			flex-direction: row;
			align-items: flex-end;
			width: 100%;
		}
		.big {
			width: 96px;
		}
		.also {
			display: none;
		}
	}
</style>
