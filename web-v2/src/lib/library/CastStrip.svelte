<script lang="ts">
	import Rail from '#lib/ui/Rail.svelte';
	import Art from '#lib/ui/Art.svelte';
	import type { DiscoverCast } from './discoverDetail.js';

	let { cast }: { cast: DiscoverCast[] } = $props();
</script>

{#if cast.length}
	<Rail title="Cast">
		{#each cast as p, i (i + p.name)}
			<div class="person">
				<span class="ph">
					<Art src={p.profile_url} alt="" ratio="3 / 4" seed={p.name} position="50% 20%" />
				</span>
				<strong>{p.name}</strong>
				{#if p.character}<span class="role">{p.character}</span>{/if}
			</div>
		{/each}
	</Rail>
{/if}

<style>
	.person {
		flex: none;
		width: clamp(120px, 9vw, 168px);
		display: flex;
		flex-direction: column;
		gap: 2px;
		scroll-snap-align: start;
	}
	.ph {
		display: block;
		border-radius: var(--r2);
		overflow: hidden;
		margin-bottom: 8px;
	}
	strong {
		font-size: var(--fs-sm);
		font-weight: 650;
	}
	.role {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
</style>
