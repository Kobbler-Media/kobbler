<script lang="ts">
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import { auth } from '#lib/state/auth.svelte.js';
	import { providerLinks, type EntityKind } from './identifiers.js';

	let {
		identifiers,
		kind
	}: { identifiers: Record<string, string> | null | undefined; kind: EntityKind } = $props();

	const links = $derived(auth.isKids ? [] : providerLinks(identifiers, kind));
</script>

{#if links.length}
	<ul aria-label="On other sites">
		{#each links as l (l.label)}
			<li>
				<a href={l.href} target="_blank" rel="noopener noreferrer">
					{l.label}<ExternalLink size={14} aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0 20px;
	}
	a {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--hit);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
	}
	a:hover {
		color: var(--action);
	}
</style>
