<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { longpress, Menu, StatusPill } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { TvEpisode, TvSeason } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { formatRuntime, joinMeta } from '#lib/media/format.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import { copyLine } from '#lib/media/copy.js';
	import { airLabel, episodeCode, episodeName, episodeProgress, isUnaired } from './episodes.js';
	import { act } from './act.js';

	let {
		episode: e,
		season,
		fallbackArt,
		selecting = false,
		selected = false,
		ontoggle,
		onlongpress,
		onrelease,
		ondeletefiles
	}: {
		episode: TvEpisode;
		season: TvSeason;
		fallbackArt?: string | null;
		selecting?: boolean;
		selected?: boolean;
		ontoggle?: (shift: boolean) => void;
		/** Touch only: starts selecting with this episode. */
		onlongpress?: () => void;
		onrelease: () => void;
		/** Absent for anyone the server would refuse. */
		ondeletefiles?: () => void;
	} = $props();

	let menuOpen = $state(false);
	let placement = $state<'below' | 'above'>('below');

	// Rows near the bottom of the page would push the menu past the end of the document.
	function openMenu(e: MouseEvent) {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		placement = r.bottom > innerHeight - 420 && r.top > 380 ? 'above' : 'below';
		menuOpen = !menuOpen;
	}
	const code = $derived(episodeCode(season, e));
	const name = $derived(episodeName(e));
	const progress = $derived(episodeProgress(e));
	const pill = $derived(e.is_in_library ? null : statusPill(false, e.want_status));
	const wanted = $derived(isActivelyWanted(e.want_status));
	const playHref = $derived(route('/play/[kind]/[id]', { kind: 'episode', id: e.id }));
	const detailHref = $derived(route('/tv/episodes/[id]', { id: e.id }));
	const meta = $derived(joinMeta(airLabel(e), formatRuntime(e.runtime)));

	function setWatched(v: boolean) {
		menuOpen = false;
		void act(
			() =>
				api.updateEpisodeWatchState(e.id, {
					watched: v,
					watched_at: v ? new Date().toISOString() : null,
					position_seconds: v ? null : 0
				}),
			v ? `Marked ${code} as watched` : `Marked ${code} as unwatched`,
			'Could not update watched state'
		);
	}

	function setWanted(v: boolean) {
		menuOpen = false;
		void act(
			() => (v ? api.wantEpisode(e.id) : api.unwantEpisode(e.id)),
			v ? `Wanted ${code}` : `Removed ${code} from Wanted`,
			'Could not update Wanted'
		);
	}
</script>

<li
	class="row"
	class:dim={!e.is_in_library && isUnaired(e)}
	class:selected
	use:longpress={() => !selecting && onlongpress?.()}
>
	{#if selecting}
		<button
			type="button"
			class="hit"
			aria-pressed={selected}
			aria-label="Select {code} {name}"
			onclick={(ev) => ontoggle?.(ev.shiftKey)}
		></button>
		<span class="pick" aria-hidden="true">
			{#if selected}<Check size={16} strokeWidth={3} />{/if}
		</span>
	{/if}
	<a
		class="still"
		href={e.is_in_library ? playHref : detailHref}
		aria-label={e.is_in_library ? `Play ${code}` : `${code} details`}
		tabindex="-1"
	>
		<Art src={e.still_url ?? fallbackArt} ratio="16 / 9" seed={name} />
		{#if e.is_in_library}<span class="play"><Play size={18} fill="currentColor" /></span>{/if}
		{#if progress}<span class="bar"><span style:width="{progress}%"></span></span>{/if}
	</a>
	<div class="text">
		<a class="title" href={detailHref}><span class="code">{code}</span> {name}</a>
		{#if meta}<div class="meta muted">{meta}</div>{/if}
		{#if e.description}<p class="desc muted">{e.description}</p>{/if}
		{#if auth.canManage && e.file}<p class="copy" title={copyLine(e.file)}>
				<span>Copy:</span>
				{copyLine(e.file)}
			</p>{/if}
	</div>
	<div class="end">
		{#if e.watched}<span class="watched" title="Watched" aria-label="Watched">
				<Check size={16} strokeWidth={2.6} />
			</span>{/if}
		{#if pill && (wanted || e.want_status === 'failed' || e.want_status === 'search_failed' || e.want_status === 'ingesting')}<StatusPill
				{...pill}
			/>{/if}
		<div class="more">
			<button
				class="icon-btn"
				aria-label="Actions for {code}"
				aria-haspopup="menu"
				aria-expanded={menuOpen}
				onclick={openMenu}
			>
				<Ellipsis size={20} />
			</button>
			<Menu
				open={menuOpen}
				onClose={() => (menuOpen = false)}
				label="Actions for {code}"
				{placement}
			>
				{#if e.is_in_library}
					<a role="menuitem" href={playHref}>{progress ? 'Resume' : 'Play'}</a>
					{#if progress}<a role="menuitem" href={playHref + '?from=0'}>
							Play from the beginning
						</a>{/if}
				{/if}
				<button role="menuitem" onclick={() => setWatched(!e.watched)}>
					{e.watched ? 'Mark as unwatched' : 'Mark as watched'}
				</button>
				<a role="menuitem" href={detailHref}>Episode details</a>
				{#if auth.canManage}
					<hr />
					{#if !e.is_in_library}
						{#if wanted}
							<button role="menuitem" onclick={() => setWanted(false)}>Remove from Wanted</button>
						{:else}
							<button role="menuitem" onclick={() => setWanted(true)}>Want this episode</button>
						{/if}
					{/if}
					<button
						role="menuitem"
						onclick={() => {
							menuOpen = false;
							onrelease();
						}}
					>
						Search releases…
					</button>
					{#if e.is_in_library && ondeletefiles}
						<hr />
						<button
							role="menuitem"
							class="danger"
							onclick={() => {
								menuOpen = false;
								ondeletefiles();
							}}
						>
							Delete file…
						</button>
					{/if}
				{/if}
			</Menu>
		</div>
	</div>
</li>

<style>
	.row {
		display: flex;
		align-items: flex-start;
		gap: 16px;
		padding: 12px;
		border-radius: var(--r3);
	}
	.row:hover,
	.row.selected {
		background: var(--elev1);
	}
	.dim .still,
	.dim .text {
		opacity: 0.6;
	}
	.row {
		position: relative;
	}
	.hit {
		position: absolute;
		inset: 0;
		z-index: 2;
		border-radius: inherit;
	}
	.hit:focus-visible {
		outline-offset: -2px;
	}
	.row.selected {
		background: color-mix(in srgb, var(--action) 12%, var(--elev1));
	}
	.pick {
		display: grid;
		place-items: center;
		flex: none;
		width: 24px;
		height: 24px;
		margin: 0 4px;
		align-self: center;
		border-radius: var(--r1);
		border: 2px solid var(--text-lo);
		color: var(--on-action);
	}
	.selected .pick {
		background: var(--action);
		border-color: var(--action);
	}
	.still {
		position: relative;
		flex: none;
		width: clamp(128px, 16vw, 240px);
		border-radius: var(--r2);
		overflow: hidden;
	}
	.play {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		color: var(--cover-text);
		opacity: 0;
		background: var(--scrim);
		transition: opacity 0.15s;
	}
	.still:hover .play,
	.still:focus-visible .play {
		opacity: 1;
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 4px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-top: 2px;
	}
	.title {
		font-weight: 650;
		font-size: var(--fs-md);
	}
	.title:hover {
		color: var(--action);
	}
	.code {
		color: var(--text-lo);
		font-weight: 600;
		margin-right: 4px;
	}
	.meta {
		font-size: var(--fs-sm);
	}
	.desc {
		margin: 4px 0 0;
		font-size: var(--fs-sm);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		max-width: 720px;
	}
	.copy {
		margin: 2px 0 0;
		font-size: var(--fs-xs);
		color: var(--text-lo);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 720px;
	}
	.copy span {
		color: var(--text-md);
		font-weight: 600;
	}
	.end {
		display: flex;
		align-items: center;
		gap: 8px;
		flex: none;
	}
	.watched {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--ok);
		color: var(--bg);
	}
	.more {
		position: relative;
	}
	@media (max-width: 699px) {
		.row {
			gap: 12px;
			padding: 10px 4px;
			flex-wrap: wrap;
		}
		.desc {
			display: none;
		}
		.end {
			margin-left: auto;
		}
		.text {
			flex-basis: calc(100% - 140px - 120px);
		}
	}
</style>
