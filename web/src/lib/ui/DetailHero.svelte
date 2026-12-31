<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Art from './Art.svelte';
	import FactLine from './FactLine.svelte';
	import MoreMenu from './MoreMenu.svelte';
	import { provideOverflow } from './actionOverflow.svelte.js';
	import { factGroups, type FactLine as Facts } from './facts.js';
	import { tintOf } from '#lib/media/tint.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { backClick } from '#lib/shell/trail.js';

	let {
		title,
		backdrop,
		poster,
		logo,
		heading,
		back,
		facts,
		pills,
		scores,
		rating,
		note,
		overview,
		actions,
		progress,
		tint = $bindable()
	}: {
		title: string;
		backdrop?: string | null;
		poster?: string | null;
		logo?: string | null;
		/** What this page is about within the title: the episode, under the show's name. */
		heading?: string;
		back?: { label: string; href: string };
		facts?: Facts;
		pills?: Snippet;
		/** What others made of it, which leads the facts. */
		scores?: Snippet;
		/** What you made of it, which ends them. */
		rating?: Snippet;
		/** One quiet line under the facts. */
		note?: string | null;
		overview?: string | null;
		actions?: Snippet;
		progress?: number | null;
		tint?: string;
	} = $props();

	const hasFacts = $derived(factGroups(facts).length > 0);
	const overflow = provideOverflow();
	let failedLogo = $state<string>();

	$effect(() => shell.showBack(back ?? null));
	let expanded = $state(false);
</script>

<!-- Always dark, as tints and most logos are made for it; in the light theme it ends at an edge. -->
<section class="hero" data-theme="dark" style:--tint={tint ?? 'var(--bg)'}>
	<div class="art wide">
		<Art
			src={backdrop ?? poster}
			alt=""
			eager
			seed={title}
			position="50% 25%"
			onload={(img) => (tint = tintOf(img) ?? tint)}
		/>
	</div>
	<div class="art tall">
		<Art
			src={backdrop ?? poster}
			alt=""
			eager
			seed={title}
			position={backdrop ? '50% 25%' : '50% 20%'}
		/>
	</div>
	<div class="scrim"></div>

	{#if back}
		<a class="back" href={back.href} onclick={backClick}><ChevronLeft size={18} /> {back.label}</a>
	{/if}

	<div class="content">
		{#if logo && failedLogo !== logo}
			<img class="logo" src={logo} alt={title} onerror={() => (failedLogo = logo)} />
			<h1 class="sr-only">{title}</h1>
		{:else}
			<h1 class="title">{title}</h1>
		{/if}
		{#if heading}<p class="heading">{heading}</p>{/if}
		{#if hasFacts || scores || rating}
			<div class="facts">
				{@render scores?.()}
				{#if facts}<FactLine {facts} />{/if}
				{@render rating?.()}
			</div>
		{/if}
		{#if note}<p class="note">{note}</p>{/if}
		{#if pills}<div class="pills">{@render pills()}</div>{/if}
		{#if overview}
			<p class={['overview', { expanded }]}>
				{overview}
			</p>
			{#if overview.length > 260}
				<button class="more" onclick={() => (expanded = !expanded)}>
					{expanded ? 'Less' : 'More'}
				</button>
			{/if}
		{/if}
		{#if actions}
			<div class="actions" {@attach overflow.watch}>
				{@render actions()}
				{#if overflow.hidden.length && !overflow.hosted}<MoreMenu />{/if}
			</div>
		{/if}
		{#if progress}<div class="progress"><span style:width="{progress}%"></span></div>{/if}
	</div>
</section>

<style>
	.hero {
		/* Mostly page colour: enough of the title's hue to carry on below, dark enough for text. */
		--hero-foot: color-mix(in srgb, var(--tint) 40%, var(--bg));
		position: relative;
		margin-top: calc(-1 * var(--topbar-h));
		min-height: clamp(420px, 34vw, 600px);
		display: flex;
		align-items: flex-end;
		padding: calc(var(--topbar-h) + 56px) var(--gutter) 28px;
		background: var(--tint);
		color: var(--text-hi);
		transition: background 0.6s var(--ease);
		isolation: isolate;
	}
	.art {
		position: absolute;
		inset: 0 0 0 auto;
		z-index: -2;
	}
	.art.wide {
		width: min(100%, max(72%, 900px));
		mask-image:
			linear-gradient(to right, transparent 0%, black 35%),
			linear-gradient(to bottom, black 65%, transparent 100%);
		mask-composite: intersect;
	}
	.art.tall {
		display: none;
	}
	.scrim {
		position: absolute;
		inset: 0;
		z-index: -1;
		background:
			linear-gradient(
				to top,
				var(--hero-foot) 0%,
				color-mix(in srgb, var(--hero-foot) 70%, transparent) 14%,
				transparent 40%
			),
			linear-gradient(
				to right,
				color-mix(in srgb, var(--tint) 92%, transparent) 0%,
				transparent 65%
			);
	}
	/* The title's colour carries on behind the tabs and the first rows, then settles into the page.
	   What follows the hero is positioned so it paints over this run-off (and stays clickable). */
	.hero ~ :global(*:not([style*='position'])) {
		position: relative;
	}
	.hero::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 100%;
		height: 360px;
		z-index: -3;
		pointer-events: none;
		background: linear-gradient(to bottom, var(--hero-foot), var(--bg));
	}
	:global(html[data-theme='light']) .hero::after {
		display: none;
	}
	.back {
		position: absolute;
		top: calc(var(--topbar-h) + 4px);
		left: var(--gutter);
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: 34px;
		padding: 0 14px 0 10px;
		border-radius: var(--pill);
		background: rgba(12, 10, 8, 0.55);
		color: var(--cover-text);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.back::after {
		content: '';
		position: absolute;
		inset: -5px 0;
	}
	.content {
		--text-md: color-mix(in srgb, var(--text-hi) 84%, transparent);
		position: relative;
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 14px;
		text-shadow: var(--hero-shadow);
	}
	/* The tint can be light and the art anything, so the words bring their own dark. */
	.content::before {
		content: '';
		position: absolute;
		inset: -48px auto -28px calc(-1 * var(--gutter));
		z-index: -1;
		width: min(1040px, 100% + 2 * var(--gutter));
		background: rgba(12, 10, 8, 0.62);
		mask-image:
			linear-gradient(to right, black 62%, transparent),
			linear-gradient(to bottom, transparent, black 64px, black 55%, transparent);
		mask-composite: intersect;
		pointer-events: none;
	}
	.title,
	.heading,
	.facts,
	.overview {
		max-width: 680px;
	}
	.logo {
		width: auto;
		max-width: min(460px, 90%);
		max-height: clamp(84px, 9vw, 170px);
		object-fit: contain;
		object-position: left bottom;
		align-self: flex-start;
		filter: drop-shadow(0 4px 18px rgba(0, 0, 0, 0.55));
	}
	.title {
		font-size: clamp(34px, 3.6vw, 60px);
		font-weight: 700;
		letter-spacing: -0.02em;
	}
	.heading {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
		font-weight: 650;
		line-height: 1.2;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 14px;
		color: var(--text-hi);
	}
	.note {
		margin-top: -6px;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	/* Above the padded touch target of the rating, which reaches into the next line. */
	.facts :global(a) {
		position: relative;
	}
	.actions > :global(*) {
		flex: none;
	}
	.actions > :global([hidden]) {
		display: none;
	}
	.actions :global(.btn) {
		white-space: nowrap;
		min-height: 48px;
		padding: 0 24px;
		font-size: var(--fs-lg);
	}
	.actions :global(.lead) {
		display: flex;
	}
	.actions :global(.lead .btn) {
		flex: 1;
		font-weight: 700;
	}
	.pills {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		text-shadow: none;
	}
	/* After .pills, which weighs the same. */
	.pills:not(:has(:global(*))) {
		display: none;
	}
	.overview {
		color: var(--text-md);
		line-height: 1.6;
		display: -webkit-box;
		-webkit-line-clamp: 4;
		line-clamp: 4;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.overview.expanded {
		display: block;
	}
	.more {
		align-self: flex-start;
		color: var(--text-hi);
		font-weight: 650;
		font-size: var(--fs-sm);
		margin-top: -8px;
	}
	.actions {
		display: flex;
		gap: 12px;
		align-items: center;
		margin-top: 4px;
		text-shadow: none;
	}
	.progress {
		width: min(380px, 100%);
		height: 4px;
		border-radius: 2px;
		background: var(--progress-track);
		overflow: hidden;
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--action);
	}
	@media (max-width: 700px) {
		/* A short wide crop, so the title and the primary action land above the fold. */
		/* The art runs behind the whole hero, so the title sits on the picture instead of below it. */
		.hero {
			min-height: 0;
			padding-top: min(40vw, 190px);
			padding-bottom: 20px;
		}
		.art.wide {
			display: none;
		}
		.art.tall {
			display: block;
			inset: 0;
			height: auto;
		}
		.scrim {
			background:
				linear-gradient(to bottom, rgba(12, 10, 8, 0.45) 0%, transparent 18%),
				linear-gradient(
					to top,
					var(--hero-foot) 0%,
					color-mix(in srgb, var(--bg) 88%, transparent) 40%,
					color-mix(in srgb, var(--bg) 60%, transparent) 62%,
					transparent 85%
				);
		}
		.content {
			align-items: stretch;
		}
		.overview {
			color: var(--text-hi);
		}
		.logo {
			max-height: 84px;
			max-width: 70%;
		}
		.back {
			display: none;
		}
		/* Phone: the primary action takes the row; the rest become a quiet icon row under it. */
		.actions {
			flex-wrap: wrap;
			gap: 10px 4px;
		}
		.actions > :global(.btn-primary),
		.actions > :global(.lead) {
			flex: 1 1 100%;
		}
		/* A text-only secondary (no icon to stand on) stays a button and takes the row. */
		.actions > :global(.btn:not(.btn-primary):not(:has(svg))) {
			flex: 1 1 100%;
		}
		.actions > :global(.btn:not(.btn-primary):has(svg)),
		.actions > :global(div:has(> .icon-btn)) {
			flex: 1 1 0;
			display: flex;
			justify-content: center;
		}
		.actions > :global(.btn:not(.btn-primary):has(svg)) {
			flex-direction: column;
			justify-content: center;
			height: 60px;
			padding: 0;
			gap: 4px;
			line-height: 1.2;
			border: 0;
			background: transparent;
			font-size: var(--fs-xs);
			color: var(--text-md);
		}
		.actions :global(.icon-btn.ringed) {
			width: auto;
			min-width: var(--hit);
			height: 60px;
			padding: 0;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 4px;
			line-height: 1.2;
			border-color: transparent;
			background: transparent;
			color: var(--text-md);
		}
		.actions > :global(*) :global(svg),
		.actions > :global(.btn) :global(svg) {
			width: 22px;
			height: 22px;
		}
		.actions :global([role='menuitem'] svg) {
			width: 18px;
			height: 18px;
		}
		.actions :global(.icon-btn.ringed)::after {
			content: 'More';
			font-size: var(--fs-xs);
			font-weight: 600;
		}
	}
</style>
