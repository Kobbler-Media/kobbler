<script lang="ts">
	import { route } from '#lib/shell/link.js';
	import Rail from './Rail.svelte';
	import Art from './Art.svelte';

	let {
		title = 'Cast',
		people
	}: {
		title?: string;
		people: { id: string; name: string; role?: string | null; image?: string | null }[];
	} = $props();
</script>

{#if people.length}
	<Rail {title}>
		{#each people as p (p.id + (p.role ?? ''))}
			<a class="person" href={route('/people/[id]', { id: p.id })}>
				<span class="ph">
					<Art src={p.image} alt="" ratio="3 / 4" seed={p.name} position="50% 20%" />
				</span>
				<strong>{p.name}</strong>
				{#if p.role}<span class="role">{p.role}</span>{/if}
			</a>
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
	.person:hover strong {
		color: var(--action);
	}
</style>
