<script lang="ts">
	import { onDestroy } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Art from '#lib/ui/Art.svelte';
	import Rail from '#lib/ui/Rail.svelte';
	import { Tabs, Menu, Confirm, toasts } from '@koblibs/ui';
	import CreditCard from '#lib/library/CreditCard.svelte';
	import PersonManage from '#lib/library/PersonManage.svelte';
	import * as api from '#lib/api/index.js';
	import type { PersonFilmographyCredit } from '#lib/api/types.js';
	import {
		groupCredits,
		lifeDates,
		markDismissed,
		markWanted,
		splitCredits,
		wantable,
		type Credit,
		type FilmFilter
	} from '#lib/library/filmography.js';
	import { joinMeta } from '#lib/media/format.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { backClick } from '#lib/shell/trail.js';

	let { data } = $props();

	shell.overArt = true;
	shell.back = { label: 'People', href: link('/people') };
	onDestroy(() => shell.reset());

	const p = $derived(data.person);

	let credits = $state<PersonFilmographyCredit[]>([]);
	let tab = $state('films');
	let filter = $state<FilmFilter>({ type: 'all', media: 'all' });
	let showHidden = $state(false);
	let menuOpen = $state(false);
	let confirmWantAll = $state(false);
	let bioOpen = $state(false);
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
	const facts = $derived(
		joinMeta(p.known_for_department, lifeDates(p.birth_date, p.death_date), p.place_of_birth)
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

<div class="person" style:--gutter="clamp(16px, 3vw, 48px)">
	<a class="back" href={link('/people')} onclick={backClick}><ChevronLeft size={18} /> People</a>
	<header class="hero">
		<div class="portrait">
			<Art src={image} alt="" ratio="2 / 3" seed={p.name} position="50% 20%" eager />
		</div>
		<div class="info">
			<h1>{p.name}</h1>
			{#if facts}<p class="facts">{facts}</p>{/if}
			<p class="muted">
				{joinMeta(
					split.inLibrary.length ? `${split.inLibrary.length} in your library` : null,
					grouped.length ? `${grouped.length} credits` : null
				)}
			</p>
			{#if p.bio}
				<p class="bio" class:open={bioOpen}>{p.bio}</p>
				{#if p.bio.length > 360}<button class="more-link" onclick={() => (bioOpen = !bioOpen)}>
						{bioOpen ? 'Less' : 'More'}
					</button>{/if}
			{/if}
			{#if auth.canManage}
				<div class="actions">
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
						<Menu
							open={menuOpen}
							onClose={() => (menuOpen = false)}
							label="More actions"
							align="start"
						>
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
							<button role="menuitem" onclick={() => (tab = 'manage')}>
								Edit details and following
							</button>
						</Menu>
					</div>
				</div>
			{/if}
		</div>
	</header>

	<Tabs {tabs} bind:value={tab} label="Person sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'manage' && auth.canManage}
			<PersonManage person={p} onimage={() => (imageVersion = Date.now())} />
		{:else}
			{#if data.film.error}
				<p class="err">Filmography unavailable: {data.film.error}</p>
			{:else if grouped.length}
				<div class="filters">
					<select class="select" aria-label="Credit type" bind:value={filter.type}>
						<option value="all">Acting and crew</option>
						<option value="cast">Acting</option>
						<option value="crew">Crew</option>
					</select>
					<select class="select" aria-label="Media" bind:value={filter.media}>
						<option value="all">Movies and TV</option>
						<option value="movie">Movies</option>
						<option value="tv">TV</option>
					</select>
				</div>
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
	.hero {
		display: flex;
		gap: clamp(20px, 3vw, 40px);
		padding: 16px var(--gutter) 28px;
		align-items: flex-end;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 34px;
		margin: 4px var(--gutter) 0;
		padding: 0 14px 0 10px;
		border-radius: var(--pill);
		background: var(--elev1);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.portrait {
		flex: none;
		width: clamp(140px, 16vw, 260px);
		border-radius: var(--r3);
		overflow: hidden;
		box-shadow: var(--shadow-lift);
	}
	.info {
		display: flex;
		flex-direction: column;
		gap: 10px;
		max-width: 760px;
	}
	h1 {
		font-size: clamp(32px, 3.4vw, 56px);
		font-weight: 700;
	}
	.facts {
		color: var(--text-md);
	}
	.bio {
		color: var(--text-md);
		line-height: 1.6;
		display: -webkit-box;
		-webkit-line-clamp: 5;
		line-clamp: 5;
		-webkit-box-orient: vertical;
		overflow: hidden;
		white-space: pre-line;
	}
	.bio.open {
		display: block;
	}
	.more-link {
		align-self: flex-start;
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	.actions {
		display: flex;
		gap: 12px;
		align-items: center;
		flex-wrap: wrap;
		margin-top: 6px;
	}
	.menu-anchor {
		position: relative;
	}
	.panel {
		padding-top: 12px;
	}
	.filters {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		padding: 16px var(--gutter) 0;
	}
	.filters .select {
		width: auto;
	}
	.err {
		color: var(--err);
		padding: 16px var(--gutter);
	}
	.hidden-toggle {
		padding: 24px var(--gutter) 0;
	}
	@media (max-width: 700px) {
		/* The top bar's arrow is the way back on phones. */
		.back {
			display: none;
		}
		.hero {
			flex-direction: column;
			align-items: center;
			text-align: center;
		}
		.info {
			align-items: center;
		}
		.actions {
			justify-content: center;
		}
	}
</style>
