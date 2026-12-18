<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import type { TvEpisode } from '#lib/api/types.js';
	import { Menu, StatusPill } from '@koblibs/ui';
	import { auth } from '#lib/state/auth.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { formatRuntime } from '#lib/media/format.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import { eventLabel } from './sports.js';

	let {
		event: e,
		onwatched,
		onwant,
		onreleases
	}: {
		event: TvEpisode;
		onwatched: (e: TvEpisode) => void;
		onwant: (e: TvEpisode, want: boolean) => void;
		onreleases: (e: TvEpisode) => void;
	} = $props();

	let menuOpen = $state(false);
	const pill = $derived(e.is_in_library ? null : statusPill(false, e.want_status));
	const wanted = $derived(isActivelyWanted(e.want_status));
</script>

<li class="ev" class:watched={e.watched}>
	<a class="main" href={route('/sports/events/[id]', { id: e.id })}>
		<span class="t">{eventLabel(e)}</span>
		<span class="m">
			{#if e.watched}<Check size={14} aria-label="Watched" />{/if}{formatRuntime(e.runtime)}
		</span>
	</a>
	{#if pill}<StatusPill {...pill} />{/if}
	{#if e.is_in_library}
		<a
			class="btn btn-quiet btn-sm"
			href={route('/play/[kind]/[id]', { kind: 'episode', id: e.id })}
		>
			<Play size={16} fill="currentColor" /> Play
		</a>
	{/if}
	<div class="more">
		<button
			class="icon-btn"
			aria-label="More for {eventLabel(e)}"
			aria-haspopup="menu"
			aria-expanded={menuOpen}
			onclick={() => (menuOpen = !menuOpen)}
		>
			<Ellipsis size={20} />
		</button>
		<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="Event actions">
			<button
				role="menuitem"
				onclick={() => {
					menuOpen = false;
					onwatched(e);
				}}
			>
				{e.watched ? 'Mark as unwatched' : 'Mark as watched'}
			</button>
			{#if auth.canManage && !e.is_in_library}
				<button
					role="menuitem"
					onclick={() => {
						menuOpen = false;
						onwant(e, !wanted);
					}}
				>
					{wanted ? 'Remove from Wanted' : 'Add to Wanted'}
				</button>
			{/if}
			{#if auth.canManage}
				<button
					role="menuitem"
					onclick={() => {
						menuOpen = false;
						onreleases(e);
					}}
				>
					Search releases…
				</button>
			{/if}
		</Menu>
	</div>
</li>

<style>
	.ev {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 56px;
		padding: 4px 4px 4px 0;
		border-bottom: 1px solid var(--line-soft);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		padding: 6px 10px;
		border-radius: var(--r1);
	}
	.main:hover {
		background: var(--elev1);
	}
	.t {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.watched .t {
		color: var(--text-md);
	}
	.m {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.more {
		position: relative;
	}
	@media (max-width: 560px) {
		.ev :global(.pill) {
			display: none;
		}
	}
</style>
