<script lang="ts">
	import Art from '#lib/ui/Art.svelte';
	import { hubTiles } from '#lib/library/hub.js';

	let { data } = $props();
	const tiles = $derived(hubTiles(data.stats, data.art));
</script>

<svelte:head><title>Library · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head"><h1>Library</h1></header>
	<ul class="hub">
		{#each tiles as t (t.key)}
			<li>
				<a href={t.href} class="tile">
					<Art src={t.image} alt="" seed={t.label} position={t.portrait ? '50% 20%' : '50% 30%'} />
					<span class="scrim">
						<strong>{t.label}</strong>
						<span>{t.count}</span>
					</span>
				</a>
			</li>
		{/each}
	</ul>
</div>

<style>
	.hub {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: 16px;
	}
	.tile {
		position: relative;
		display: block;
		aspect-ratio: 16 / 9;
		border-radius: var(--r3);
		overflow: hidden;
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s;
	}
	.tile:hover,
	.tile:focus-visible {
		transform: translateY(-3px);
		box-shadow: var(--shadow-lift);
	}
	.scrim {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		padding: 16px 18px;
		background: linear-gradient(
			to top,
			rgba(10, 8, 6, 0.88),
			rgba(10, 8, 6, 0.25) 55%,
			transparent
		);
		color: var(--cover-text);
	}
	strong {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
		font-weight: 700;
	}
	.scrim span {
		opacity: 0.85;
	}
	@media (max-width: 700px) {
		.hub {
			grid-template-columns: 1fr 1fr;
			gap: 12px;
		}
		.tile {
			aspect-ratio: 4 / 3;
		}
		strong {
			font-size: var(--fs-lg);
		}
	}
</style>
