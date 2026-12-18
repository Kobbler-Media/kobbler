<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import type { Tile } from '#lib/media/tile.js';

	let { tile, secondary }: { tile: Tile; secondary?: { label: string; href: string } } = $props();
	let logoFailed = $state(false);
	$effect(() => {
		void tile.logo;
		logoFailed = false;
	});
</script>

<div class="hero">
	{#key tile.key}
		<div class="content">
			{#if tile.spot?.eyebrow}<p class="eyebrow">{tile.spot.eyebrow}</p>{/if}
			{#if tile.logo && !logoFailed}
				<img class="logo" src={tile.logo} alt={tile.title} onerror={() => (logoFailed = true)} />
				<h1 class="sr-only">{tile.title}</h1>
			{:else}
				<h1 class="title">{tile.title}</h1>
			{/if}
			{#if tile.spot?.facts}<p class="facts">{tile.spot.facts}</p>{/if}
			{#if tile.spot?.overview}<p class="overview">{tile.spot.overview}</p>{/if}
			<div class="actions">
				{#if tile.spot?.action}
					<a class="btn btn-primary big" href={tile.spot.action.href}>
						{#if tile.spot.action.icon === 'play'}<Play size={18} fill="currentColor" />{/if}
						{tile.spot.action.label}
					</a>
				{/if}
				{#if secondary}<a class="btn btn-ghost big" href={secondary.href}>{secondary.label}</a>{/if}
			</div>
			{#if tile.progress}<div class="progress">
					<span style:width="{tile.progress}%"></span>
				</div>{/if}
		</div>
	{/key}
</div>

<style>
	.hero {
		min-height: clamp(420px, 21vw + 120px, 560px);
		display: flex;
		align-items: flex-end;
		padding: 24px var(--gutter) 8px;
	}
	.content {
		max-width: min(640px, 92%);
		display: flex;
		flex-direction: column;
		gap: 14px;
		text-shadow: var(--hero-shadow);
		animation: in 0.45s var(--ease);
	}
	@keyframes in {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	.eyebrow {
		color: var(--action);
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	.logo {
		width: auto;
		max-width: min(440px, 85%);
		max-height: clamp(84px, 6.5vw, 160px);
		object-fit: contain;
		object-position: left bottom;
		align-self: flex-start;
		filter: drop-shadow(0 4px 18px rgba(0, 0, 0, 0.55));
	}
	.title {
		font-size: clamp(34px, 3.4vw, 56px);
		font-weight: 700;
		letter-spacing: -0.02em;
	}
	.facts {
		color: var(--text-hi);
		font-size: var(--fs-md);
	}
	.overview {
		color: var(--text-md);
		line-height: 1.6;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.actions {
		display: flex;
		gap: 12px;
		margin-top: 6px;
		flex-wrap: wrap;
	}
	.big {
		min-height: 48px;
		padding: 0 26px;
		font-size: var(--fs-lg);
		text-shadow: none;
	}
	.progress {
		width: min(360px, 100%);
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
		.hero {
			min-height: 62vh;
			justify-content: center;
			text-align: center;
		}
		.content {
			align-items: center;
			max-width: 100%;
		}
		.logo {
			align-self: center;
			object-position: center bottom;
			max-height: 96px;
		}
		.overview {
			display: none;
		}
		.actions {
			justify-content: center;
		}
	}
</style>
