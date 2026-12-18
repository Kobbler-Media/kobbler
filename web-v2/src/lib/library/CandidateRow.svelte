<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import Art from '#lib/ui/Art.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import {
		candidateDetail,
		candidateImage,
		candidateLibraryHref,
		candidateYear,
		type Candidate
	} from './addFlows.js';

	let {
		c,
		busy = false,
		onadd
	}: { c: Candidate; busy?: boolean; onadd: (c: Candidate) => void } = $props();

	const KIND = { movie: 'Movie', tv: 'TV series', book: 'Book' } as const;
	const href = $derived(candidateLibraryHref(c));
	const inLibrary = $derived(c.kind !== 'book' && !!c.r.is_in_library);
</script>

<li class="row">
	<span class="thumb"><Art src={candidateImage(c)} alt="" ratio="2 / 3" seed={c.r.title} /></span>
	<div class="text">
		<strong>{c.r.title}</strong>
		<span class="muted">{joinMeta(KIND[c.kind], candidateYear(c), candidateDetail(c))}</span>
		{#if c.r.description}<p class="desc">{c.r.description}</p>{/if}
	</div>
	<div class="act">
		{#if href}
			<a class="btn btn-quiet btn-sm" {href}>{inLibrary ? 'In your library' : 'Open'}</a>
		{:else}
			<button class="btn btn-primary btn-sm" disabled={busy} onclick={() => onadd(c)}>
				<Plus size={16} />{busy ? 'Adding…' : c.kind === 'book' ? 'Want' : 'Add'}
			</button>
		{/if}
	</div>
</li>

<style>
	.row {
		display: grid;
		grid-template-columns: 56px 1fr auto;
		gap: 14px;
		align-items: center;
		padding: 10px;
		border-radius: var(--r3);
	}
	.row:hover {
		background: var(--elev1);
	}
	.thumb {
		display: block;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.desc {
		color: var(--text-md);
		font-size: var(--fs-sm);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	@media (max-width: 520px) {
		.row {
			grid-template-columns: 48px 1fr;
		}
		.act {
			grid-column: 2;
		}
		.desc {
			display: none;
		}
	}
</style>
