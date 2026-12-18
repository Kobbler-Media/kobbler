<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { legacyTarget } from '#lib/shell/legacy.js';
	import { link } from '#lib/shell/link.js';

	const notFound = $derived(page.status === 404);
	const moved = $derived(notFound ? legacyTarget(page.url.pathname, page.url.search) : null);

	$effect(() => {
		if (moved) goto(moved, { replaceState: true });
	});
</script>

<svelte:head>
	<title>{notFound ? 'Not found' : 'Something went wrong'} · kobbler</title>
</svelte:head>

{#if !moved}
	<main class="error-page">
		<p class="code">{page.status}</p>
		<h1>{notFound ? "We couldn't find that" : 'Something went wrong'}</h1>
		<p class="msg">
			{#if notFound}
				It may have been removed from the library, or the link is out of date.
			{:else}
				{page.error?.message ?? 'The server returned an error.'}
			{/if}
		</p>
		<div class="actions">
			{#if !notFound}<button class="btn btn-primary" onclick={() => location.reload()}>
					Try again
				</button>{/if}
			<a class="btn btn-quiet" href={link('/')}>Go to Discover</a>
		</div>
	</main>
{/if}

<style>
	.error-page {
		min-height: 70dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		padding: 24px;
		text-align: center;
	}
	.code {
		font-family: var(--font-display);
		font-size: 64px;
		font-weight: 700;
		color: var(--text-xlo);
	}
	h1 {
		font-size: var(--fs-2xl);
	}
	.msg {
		color: var(--text-md);
		max-width: 480px;
	}
	.actions {
		display: flex;
		gap: 12px;
		margin-top: 12px;
	}
</style>
