<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Info from '@lucide/svelte/icons/info';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import { longpress, Menu } from '@koblibs/ui';
	import Art from '#lib/ui/Art.svelte';
	import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
	import ChooseStream from '#lib/player/stream/ChooseStream.svelte';
	import SelectDot from '#lib/ui/SelectDot.svelte';
	import type { EpisodeView } from './episodeView.js';

	let {
		episode: e,
		title,
		selecting = false,
		selected = false,
		onselect,
		onwatched,
		onwant
	}: {
		episode: EpisodeView;
		/** The show, when it is not in the library yet. */
		title?: DiscoverTitle;
		selecting?: boolean;
		selected?: boolean;
		/** Absent where there is nothing to do with a selection. */
		onselect?: (shift: boolean) => void;
		onwatched?: (v: boolean) => void;
		onwant?: (v: boolean) => void;
	} = $props();

	let open = $state(false);
	let menu = $state(false);
	let choosing = $state(false);
	const here = $derived(e.state === 'library');
	// A download under way has nothing left to want; a missing or coming one does.
	const wantable = $derived(!!onwant && !here && e.state !== 'busy');

	const streams = $derived(!here && !!e.play);

	function hold() {
		if (!selecting) onselect?.(false);
	}
</script>

{#snippet still()}
	<Art src={e.art} ratio="16 / 9" seed={e.name} />
	{#if e.play}<span class="play"><span><Play size={20} fill="currentColor" /></span></span>{/if}
	{#if !here}<span class="tag {e.state}">{e.label}</span>{/if}
	{#if e.watched}<span class="seen" title="Watched">
			<Check size={13} strokeWidth={3} aria-hidden="true" /><span class="sr-only">Watched</span>
		</span>{/if}
	{#if e.progress}<span class="bar"><span style:width="{e.progress}%"></span></span>{/if}
{/snippet}

{#snippet words()}
	<span class="title">
		{e.name}
	</span>
	{#if e.meta}<span class="meta">{e.meta}</span>{/if}
	{#if e.description}<span class={['desc', { open }]}>{e.description}</span>{/if}
{/snippet}

<li
	class={[
		'row',
		{ selectable: !!onselect, away: !here, streams: e.state === 'stream', selected, selecting }
	]}
	{@attach longpress(hold)}
>
	{#if onselect}
		<SelectDot checked={selected} active={selecting} label={e.heading} ontoggle={onselect} />
		{#if selecting}<button
				class="hit"
				tabindex="-1"
				aria-hidden="true"
				onclick={(ev) => onselect(ev.shiftKey)}
			></button>{/if}
	{/if}

	{#if e.play}
		<a class="still" href={e.play} aria-label="{e.progress ? 'Resume' : 'Play'} {e.ref}">
			{@render still()}
		</a>
	{:else}
		<span class="still">{@render still()}</span>
	{/if}

	{#if e.description || !e.details}
		<button class="text" aria-expanded={open} onclick={() => (open = !open)}>
			{@render words()}
		</button>
	{:else}
		<a class="text" href={e.details}>{@render words()}</a>
	{/if}

	{#if onwatched || wantable || streams || e.details}
		<div class="end">
			<button
				class="icon-btn"
				aria-label="{e.ref} actions"
				aria-haspopup="menu"
				aria-expanded={menu}
				onclick={() => (menu = !menu)}
			>
				<Ellipsis size={20} />
			</button>
			<Menu open={menu} onClose={() => (menu = false)} label="{e.ref} actions">
				{#if streams}
					<button role="menuitem" onclick={() => (choosing = true)}>
						<ListVideo size={18} /> Choose a stream
					</button>
				{/if}
				{#if wantable}
					<button role="menuitem" onclick={() => onwant?.(!e.wanted)}>
						<Bookmark size={18} fill={e.wanted ? 'currentColor' : 'none'} />
						{e.wanted ? 'Stop looking for it' : `Want this ${e.noun}`}
					</button>
				{/if}
				{#if onwatched}
					<button role="menuitem" onclick={() => onwatched(!e.watched)}>
						{#if e.watched}<EyeOff size={18} />{:else}<Eye size={18} />{/if}
						{e.watched ? 'Mark as unwatched' : 'Mark as watched'}
					</button>
				{/if}
				{#if e.details}
					<a role="menuitem" href={e.details}><Info size={18} /> About this {e.noun}</a>
				{/if}
			</Menu>
		</div>
	{/if}
</li>
{#if choosing && e.play}
	<ChooseStream href={e.play} {title} onclose={() => (choosing = false)} />
{/if}

<style>
	.row {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: 16px;
		padding: 8px;
		border-radius: var(--r3);
		content-visibility: auto;
		contain-intrinsic-size: auto 130px;
	}
	.row:hover {
		background: var(--elev1);
	}
	.row.selected {
		background: color-mix(in srgb, var(--action) 12%, var(--elev1));
	}
	.selecting {
		user-select: none;
	}
	.hit {
		position: absolute;
		inset: 0;
		z-index: 1;
		border-radius: inherit;
		cursor: pointer;
	}
	.still {
		position: relative;
		flex: none;
		width: clamp(132px, 15vw, 220px);
		border-radius: var(--r2);
		overflow: hidden;
	}
	/* What isn't here recedes: the picture fades, and says why. */
	.away .still > :global(.art) {
		opacity: 0.38;
		filter: grayscale(0.7);
	}
	.away .title {
		color: var(--text-md);
	}
	/* Playable all the same, so it only steps half way back. */
	.away.streams .still > :global(.art) {
		opacity: 0.7;
		filter: none;
	}
	.away.streams .title {
		color: var(--text-hi);
	}
	.play {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		opacity: 0;
		transition: opacity 0.15s;
	}
	.play > span {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding-left: 2px;
		border-radius: 50%;
		background: rgba(12, 10, 8, 0.66);
		color: var(--cover-text);
	}
	.still:hover .play,
	.still:focus-visible .play {
		opacity: 1;
	}
	.tag {
		position: absolute;
		left: 6px;
		bottom: 6px;
		padding: 2px 8px;
		border-radius: var(--r1);
		background: rgba(12, 10, 8, 0.78);
		color: var(--cover-text);
		font-size: var(--fs-xs);
		font-weight: 650;
	}
	.tag.wanted {
		background: var(--acc-wanted);
		color: var(--bg);
	}
	.tag.busy {
		background: var(--acc-down);
		color: var(--bg);
	}
	.tag.failed {
		background: var(--err);
		color: var(--bg);
	}
	.seen {
		position: absolute;
		top: 6px;
		right: 6px;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: rgba(12, 10, 8, 0.78);
		color: var(--ok);
	}
	.bar {
		position: absolute;
		inset: auto 0 0;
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
		align-self: stretch;
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding-top: 2px;
		text-align: left;
	}
	.title {
		font-weight: 650;
		font-size: var(--fs-md);
	}
	@media (hover: hover) {
		.text:hover .title {
			color: var(--action);
		}
	}
	.meta {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.desc {
		margin-top: 3px;
		max-width: 90ch;
		font-size: var(--fs-sm);
		line-height: 1.5;
		color: var(--text-lo);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.desc.open {
		display: block;
	}
	.end {
		position: relative;
		flex: none;
	}
	.end > .icon-btn {
		color: var(--text-lo);
	}
	@media (hover: none) {
		.play {
			opacity: 1;
		}
		.play > span {
			width: 36px;
			height: 36px;
			background: rgba(12, 10, 8, 0.5);
		}
	}
	@media (max-width: 699px) {
		.row {
			gap: 10px;
			margin-right: -10px;
			padding: 8px 0;
		}
		.row:hover {
			background: none;
		}
		.desc:not(.open) {
			display: none;
		}
	}
</style>
