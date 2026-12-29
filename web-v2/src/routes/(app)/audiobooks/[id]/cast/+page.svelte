<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { auth } from '#lib/state/auth.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { backClick } from '#lib/shell/trail.js';
	import CastWizard from '#lib/audiobook/cast/CastWizard.svelte';

	let { data } = $props();
	const back = $derived(
		data.book.has_audiobook
			? route('/audiobooks/[id]', { id: data.book.id })
			: route('/books/[id]', { id: data.book.id }, { tab: 'manage' })
	);
</script>

<svelte:head><title>Full cast · {data.book.title} · kobbler</title></svelte:head>

<div class="page cast-page">
	<a class="back" href={back} onclick={backClick}>
		<ArrowLeft size={18} />
		{data.book.title}
	</a>
	{#if auth.isAdmin}
		{#key data.book.id}
			<CastWizard bookId={data.book.id} initial={data.cast} />
		{/key}
	{:else}
		<h1>Full-cast audiobook</h1>
		<p class="empty">Only an admin can cast a book.</p>
	{/if}
</div>

<style>
	.cast-page {
		display: flex;
		flex-direction: column;
		gap: 16px;
		max-width: 1400px;
		margin-inline: auto;
	}
	.back {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--hit);
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.back:hover {
		color: var(--text-hi);
	}
	h1 {
		font-size: var(--fs-2xl);
	}
</style>
