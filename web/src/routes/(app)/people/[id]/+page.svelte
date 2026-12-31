<script lang="ts">
	import { onDestroy } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Rail from '#lib/ui/Rail.svelte';
	import { Tabs, Menu, Confirm, toasts } from '@koblibs/ui';
	import CreditCard from '#lib/library/CreditCard.svelte';
	import CreditFilter from '#lib/library/CreditFilter.svelte';
	import PersonHero from '#lib/library/PersonHero.svelte';
	import PersonManage from '#lib/library/PersonManage.svelte';
	import * as api from '#lib/api/index.js';
	import type { PersonFilmographyCredit } from '#lib/api/types.js';
	import {
		groupCredits,
		markDismissed,
		markWanted,
		splitCredits,
		wantable,
		type Credit,
		type FilmFilter
	} from '#lib/library/filmography.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();

	onDestroy(shell.runArtUnderBar());
	onDestroy(shell.showBack({ label: 'People', href: link('/people') }));

	const p = $derived(data.person);

	let credits = $state<PersonFilmographyCredit[]>([]);
	let tab = $state('films');
	let filter = $state<FilmFilter>({ type: 'all', media: 'all' });
	let showHidden = $state(false);
	let menuOpen = $state(false);
	let confirmWantAll = $state(false);
	let imageVersion = $state(0);

	// A primitive, so a reload of the same person doesn't reset the tab.
	const personId = $derived(p.id);
	$effect(() => {
		void personId;
		credits = data.film.credits;
		tab = 'films';
	});

	const grouped = $derived(groupCredits(credits));
	const split = $derived(splitCredits(grouped, filter));
	const toWant = $derived(wantable(grouped));
	const image = $derived(
		p.image_url ? p.image_url + (imageVersion ? `?v=${imageVersion}` : '') : null
	);
	const tabs = $derived([
		{ id: 'films', label: 'Filmography' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function want(c: Credit) {
		try {
			await api.wantPersonCredit(p.id, c.provider_id, c.media_type, c.title, c.year);
			credits = markWanted(credits, c.key);
			toasts.show(`Wanted ${c.title}`);
		} catch (e) {
			toasts.error(`Could not want ${c.title}`, e);
		}
	}

	async function dismiss(c: Credit, hide: boolean) {
		try {
			if (hide) await api.dismissPersonCredit(p.id, c.provider_id, c.media_type);
			else await api.undismissPersonCredit(p.id, c.provider_id, c.media_type);
			credits = markDismissed(credits, c.key, hide);
		} catch (e) {
			toasts.error(hide ? 'Could not hide that credit' : 'Could not show that credit again', e);
		}
	}

	async function wantAll() {
		let done = 0;
		let lastError: unknown;
		for (const c of toWant) {
			try {
				await api.wantPersonCredit(p.id, c.provider_id, c.media_type, c.title, c.year);
				credits = markWanted(credits, c.key);
				done++;
			} catch (e) {
				lastError = e;
			}
		}
		confirmWantAll = false;
		if (lastError) toasts.error(`Wanted ${done}, ${toWant.length} failed`, lastError);
		else toasts.show(`Wanted ${done} title${done === 1 ? '' : 's'}`);
	}
</script>

<svelte:head><title>{p.name} · kobbler</title></svelte:head>

{#snippet actions()}
	{#if toWant.length}
		<button class="btn btn-primary" onclick={() => (confirmWantAll = true)}>
			Want all missing ({toWant.length})
		</button>
	{/if}
	<div class="menu-anchor">
		<button
			class="icon-btn ringed"
			aria-label="More actions"
			aria-haspopup="menu"
			aria-expanded={menuOpen}
			onclick={() => (menuOpen = !menuOpen)}
		>
			<Ellipsis size={22} />
		</button>
		<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="More actions" align="start">
			<button
				role="menuitem"
				onclick={() =>
					api.refreshPersonMetadata(p.id).then(
						() => toasts.show('Refresh queued'),
						(e) => toasts.error('Could not refresh', e)
					)}
			>
				Refresh metadata
			</button>
			<button role="menuitem" onclick={() => (tab = 'manage')}> Edit details and following </button>
		</Menu>
	</div>
{/snippet}

<div class="person" style:--gutter="clamp(16px, 3vw, 48px)">
	<PersonHero
		person={p}
		{image}
		owned={split.inLibrary.length}
		credits={grouped.length}
		back={{ label: 'People', href: link('/people') }}
		actions={auth.canManage ? actions : undefined}
	/>

	<Tabs {tabs} bind:value={tab} label="Person sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'manage' && auth.canManage}
			<PersonManage person={p} onimage={() => (imageVersion = Date.now())} />
		{:else}
			{#if data.film.error}
				<p class="err">Filmography unavailable: {data.film.error}</p>
			{:else if grouped.length}
				<CreditFilter bind:filter />
			{/if}
			{#each [{ key: 'lib', title: 'In your library', items: split.inLibrary }, { key: 'missing', title: 'Not in your library', items: split.missing }] as r (r.key)}
				{#if r.items.length}
					<Rail title={r.title}>
						{#each r.items as c (c.key)}<CreditCard
								credit={c}
								manage={auth.canManage}
								onwant={want}
								ondismiss={dismiss}
							/>{/each}
					</Rail>
				{/if}
			{/each}
			{#if !data.film.error && grouped.length && !split.inLibrary.length && !split.missing.length}
				<p class="empty">No credits match these filters.</p>
			{/if}
			{#if auth.canManage && split.hidden.length}
				<div class="hidden-toggle">
					<button class="btn btn-quiet btn-sm" onclick={() => (showHidden = !showHidden)}>
						{showHidden ? 'Hide' : 'Show'}
						{split.hidden.length} hidden credit{split.hidden.length === 1 ? '' : 's'}
					</button>
				</div>
				{#if showHidden}
					<Rail title="Hidden">
						{#each split.hidden as c (c.key)}<CreditCard
								credit={c}
								manage
								onwant={want}
								ondismiss={dismiss}
							/>{/each}
					</Rail>
				{/if}
			{/if}
		{/if}
	</div>
</div>

{#if confirmWantAll}
	<Confirm
		title="Want {toWant.length} title{toWant.length === 1 ? '' : 's'}?"
		message="Every acting credit of {p.name} that isn't in your library or already wanted gets added to Wanted and searched for."
		confirmLabel="Want all"
		danger={false}
		onCancel={() => (confirmWantAll = false)}
		onConfirm={wantAll}
	/>
{/if}

<style>
	.person {
		padding-bottom: 64px;
	}
	.menu-anchor {
		position: relative;
	}
	.panel {
		padding-top: 12px;
	}
	.err {
		color: var(--err);
		padding: 16px var(--gutter);
	}
	.hidden-toggle {
		padding: 24px var(--gutter) 0;
	}
</style>
