<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Art from '#lib/ui/Art.svelte';
	import FactLine from '#lib/ui/FactLine.svelte';
	import { factGroups, type FactLine as Facts } from '#lib/ui/facts.js';
	import { tintOf } from '#lib/media/tint.js';
	import { backClick } from '#lib/shell/trail.js';
	import { shell } from '#lib/state/shell.svelte.js';

	let {
		title,
		cover,
		round = false,
		back,
		eyebrow,
		byline,
		facts,
		pills,
		overview,
		links,
		actions,
		progress
	}: {
		title: string;
		cover?: string | null;
		/** Author portraits are round; covers are 2:3. */
		round?: boolean;
		back?: { label: string; href: string };
		eyebrow?: string;
		byline?: Snippet;
		facts?: Facts;
		pills?: Snippet;
		overview?: string | null;
		links?: Snippet;
		actions?: Snippet;
		progress?: number | null;
	} = $props();

	// Books have no backdrop: the page takes a flat tint of the cover instead.
	let tint = $state<string>();
	let expanded = $state(false);
	$effect(() => shell.showBack(back ?? null));
	$effect(() => {
		void cover;
		tint = undefined;
	});
</script>

<section class="hero" style:--tint={tint ?? 'var(--elev1)'}>
	{#if back}
		<a class="back" href={back.href} onclick={backClick}><ChevronLeft size={18} /> {back.label}</a>
	{/if}
	<div class="inner">
		<div class={['cover', { round }]}>
			<Art
				src={cover}
				alt=""
				eager
				seed={title}
				ratio={round ? '1 / 1' : '2 / 3'}
				onload={(img) => (tint = tintOf(img) ?? tint)}
			/>
			{#if progress}<span class="bar"><span style:width="{progress}%"></span></span>{/if}
		</div>
		<div class="text">
			{#if eyebrow}<p class="eyebrow">{eyebrow}</p>{/if}
			<h1>{title}</h1>
			{#if byline}<div class="byline">{@render byline()}</div>{/if}
			{#if facts && factGroups(facts).length}<p class="facts"><FactLine {facts} /></p>{/if}
			{#if pills}<div class="pills">{@render pills()}</div>{/if}
			{#if overview}
				<p class={['overview', { expanded }]}>{overview}</p>
				{#if overview.length > 280}
					<button class="more" onclick={() => (expanded = !expanded)} aria-expanded={expanded}>
						{expanded ? 'Less' : 'More'}
					</button>
				{/if}
			{/if}
			{@render links?.()}
			{#if actions}<div class="actions">{@render actions()}</div>{/if}
		</div>
	</div>
</section>

<style>
	.hero {
		position: relative;
		margin-top: calc(-1 * var(--topbar-h));
		padding: calc(var(--topbar-h) + 16px) var(--gutter, clamp(16px, 3vw, 48px)) 32px;
		background: linear-gradient(
			to bottom,
			color-mix(in srgb, var(--tint) 90%, var(--bg)) 0%,
			color-mix(in srgb, var(--tint) 55%, var(--bg)) 55%,
			var(--bg) 100%
		);
		transition: background 0.6s var(--ease);
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		padding: 0 14px 0 8px;
		margin-bottom: 16px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--bg) 55%, transparent);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.inner {
		display: grid;
		grid-template-columns: clamp(170px, 16vw, 280px) minmax(0, 1fr);
		gap: clamp(24px, 3vw, 48px);
		align-items: end;
	}
	.cover {
		position: relative;
		border-radius: var(--r3);
		overflow: hidden;
		box-shadow: var(--shadow-lift);
	}
	.cover.round {
		border-radius: 50%;
	}
	.bar {
		position: absolute;
		inset: auto 0 0 0;
		height: 5px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
	}
	.text {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.eyebrow {
		font-size: var(--fs-sm);
		font-weight: 650;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--text-md);
	}
	h1 {
		font-size: clamp(30px, 3.6vw, 56px);
		font-weight: 700;
		line-height: 1.05;
		text-shadow: var(--hero-shadow);
		overflow-wrap: anywhere;
	}
	.byline {
		font-size: var(--fs-lg);
		color: var(--text-md);
	}
	.byline :global(a) {
		color: var(--text-hi);
		font-weight: 600;
	}
	.byline :global(a:hover) {
		color: var(--action);
	}
	.facts {
		color: var(--text-md);
	}
	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.overview {
		max-width: 72ch;
		color: var(--text-md);
		line-height: 1.55;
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
		font-weight: 650;
		color: var(--text-hi);
		min-height: 32px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px;
		margin-top: 8px;
	}
	@media (max-width: 700px) {
		/* The top bar's arrow is the way back on phones. */
		.back {
			display: none;
		}
		.inner {
			grid-template-columns: 1fr;
			justify-items: center;
			text-align: center;
		}
		.cover {
			width: min(38vw, 160px);
		}
		.text {
			align-items: center;
		}
		.pills,
		.actions {
			justify-content: center;
		}
		.more {
			align-self: center;
		}
	}
</style>
