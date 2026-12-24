<script lang="ts">
	import { link } from './link.js';
	import { auth } from '#lib/state/auth.svelte.js';

	/** Stands in for a page whose section this server, or a kids profile, does not have. */
	let { label, several }: { label: string; several: boolean } = $props();
	const is = $derived(several ? 'are' : 'is');
</script>

<svelte:head><title>{label} · kobbler</title></svelte:head>

<div class="page">
	<div class="off">
		{#if auth.isKids}
			<h1>{label} {is} not on this profile</h1>
		{:else}
			<h1>{label} {is} turned off</h1>
			<p class="muted">
				Nothing was deleted.
				{auth.isAdmin ? 'Turn it back on to use this page.' : 'An admin can turn it back on.'}
			</p>
		{/if}
		{#if auth.isAdmin}
			<a class="btn btn-primary" href={link('/settings/sections')}>Choose sections</a>
		{:else}
			<a class="btn btn-quiet" href={link('/')}>Go to Home</a>
		{/if}
	</div>
</div>

<style>
	.off {
		display: grid;
		justify-items: center;
		gap: 16px;
		padding: 15vh 16px;
		text-align: center;
	}
	h1 {
		font-size: var(--fs-2xl);
	}
</style>
