<script lang="ts">
	import { route } from '#lib/shell/link.js';
	import Rail from './Rail.svelte';
	import Art from './Art.svelte';

	let {
		title = 'Cast',
		people
	}: {
		title?: string;
		/** Without an id the person isn't in the library, so there is no page to open. */
		people: { id?: string; name: string; role?: string | null; image?: string | null }[];
	} = $props();
</script>

{#if people.length}
	<Rail {title}>
		{#each people as p, i (`${p.id ?? i}${p.name}${p.role ?? ''}`)}
			<svelte:element
				this={p.id ? 'a' : 'div'}
				class="person"
				href={p.id ? route('/people/[id]', { id: p.id }) : undefined}
			>
				<span class="ph">
					<Art src={p.image} alt="" ratio="3 / 4" seed={p.name} position="50% 20%" />
				</span>
				<strong>{p.name}</strong>
				{#if p.role}<span class="role">{p.role}</span>{/if}
			</svelte:element>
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
	a.person:hover strong {
		color: var(--action);
	}
</style>
