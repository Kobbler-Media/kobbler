<script lang="ts">
	import { fade } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import Play from '@lucide/svelte/icons/play';
	import type { Tile } from '#lib/media/tile.js';
	import { theme } from '#lib/state/theme.svelte.js';

	let { tile }: { tile: Tile } = $props();
	let failedLogo = $state<string>();
	// Logos are drawn for dark art, and most are white.
	const logo = $derived(theme.shown === 'dark' && failedLogo !== tile.logo ? tile.logo : null);
	const ms = (n: number) => (prefersReducedMotion.current ? 0 : n);
</script>

<!-- The height is fixed and both texts share one cell while they swap, so the rows below hold still. -->
<div class="hero">
	{#key tile.key}
		<div
			class="content"
			in:fade={{ duration: ms(320), delay: ms(140) }}
			out:fade={{ duration: ms(160) }}
		>
			{#if tile.spot?.eyebrow}<p class="eyebrow">{tile.spot.eyebrow}</p>{/if}
			{#if logo}
				<img
					class="logo"
					src={logo}
					alt=""
					fetchpriority="high"
					onerror={() => (failedLogo = tile.logo ?? undefined)}
				/>
				<h1 class="sr-only">{tile.title}</h1>
			{:else}
				<h1 class="title">{tile.title}</h1>
			{/if}
			{#if tile.spot?.facts}<p class="facts">{tile.spot.facts}</p>{/if}
			{#if tile.spot?.overview}<p class="overview">{tile.spot.overview}</p>{/if}
			<div class="act">
				<div class="actions">
					{#if tile.spot?.action}
						<a class="btn btn-primary big" href={tile.spot.action.href}>
							{#if tile.spot.action.icon === 'play'}<Play size={18} fill="currentColor" />{/if}
							{tile.spot.action.label}
						</a>
					{/if}
					{#if tile.spot?.details}
						<a class="btn btn-ghost big" href={tile.spot.details.href}>{tile.spot.details.label}</a>
					{/if}
				</div>
				{#if tile.progress}<div class="progress">
						<span style:width="{tile.progress}%"></span>
					</div>{/if}
			</div>
		</div>
	{/key}
</div>

<style>
	.hero {
		height: clamp(300px, 8vw + 180px, 360px);
		display: grid;
		align-items: end;
		padding: 16px var(--gutter) 8px;
	}
	.content {
		grid-area: 1 / 1;
		min-width: 0;
		max-width: min(640px, 92%);
		display: flex;
		flex-direction: column;
		gap: 10px;
		text-shadow: var(--hero-shadow);
	}
	.eyebrow {
		color: var(--action);
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	.logo {
		width: auto;
		max-width: min(440px, 85%);
		max-height: clamp(84px, 6.5vw, 150px);
		object-fit: contain;
		object-position: left bottom;
		align-self: flex-start;
		filter: drop-shadow(0 4px 18px rgba(0, 0, 0, 0.55));
	}
	.title {
		font-size: clamp(32px, 2.6vw, 48px);
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: -0.02em;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.facts {
		color: var(--text-hi);
		font-size: var(--fs-md);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.overview {
		color: var(--text-md);
		line-height: 1.6;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.act {
		align-self: flex-start;
		margin-top: 4px;
	}
	.actions {
		display: flex;
		gap: 12px;
	}
	.big {
		min-height: 48px;
		padding: 0 26px;
		font-size: var(--fs-lg);
		text-shadow: none;
		white-space: nowrap;
	}
	.progress {
		width: 180px;
		height: 4px;
		margin: 12px auto 0;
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
		/* With the bar above it, about two fifths of the screen. */
		.hero {
			height: clamp(220px, 40svh - var(--topbar-h), 320px);
			padding-block: 0 4px;
		}
		.content {
			align-items: center;
			text-align: center;
			max-width: 100%;
			gap: 8px;
		}
		.logo {
			align-self: center;
			object-position: center bottom;
			max-height: 68px;
			max-width: 72%;
		}
		.title {
			font-size: 28px;
		}
		.facts {
			max-width: 100%;
			font-size: var(--fs-sm);
		}
		.eyebrow,
		.overview {
			display: none;
		}
		.actions {
			justify-content: center;
			gap: 10px;
		}
		.big {
			min-height: var(--hit);
			padding: 0 20px;
			font-size: var(--fs-md);
		}
		.act {
			align-self: center;
		}
	}
</style>
