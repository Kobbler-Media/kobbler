<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { Movie } from '#lib/api/types.js';
	import IdentifyDialog from '#lib/identify/IdentifyDialog.svelte';
	import { toasts } from '@koblibs/ui';

	let { movie, onClose, onCompare }: { movie: Movie; onClose: () => void; onCompare?: () => void } =
		$props();
</script>

<!-- Re-pointing the identifiers and refreshing replaces the details, art and credits; files stay where they are. -->
<IdentifyDialog
	title="Fix match"
	{onClose}
	domain="video"
	kinds={['movie']}
	initialQuery={movie.title}
	detailsChoice={false}
	useLabel="Use this"
	outcome={() => 'kobbler then reloads the details, artwork and cast.'}
	onuse={async (s) => {
		try {
			await api.updateMovie(movie.id, { identifiers: s.identifiers });
			await api.refreshMovieMetadata(movie.id);
			toasts.show(`Matched to ${s.primary.title}${s.primary.year ? ` (${s.primary.year})` : ''}`);
			onClose();
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not change the match', e);
		}
	}}
>
	{#if onCompare}
		<p class="aside">
			<span class="muted">Right movie, wrong details? Pick each detail yourself.</span>
			<button type="button" class="btn btn-quiet btn-sm" onclick={onCompare}>
				Fill from sources
			</button>
		</p>
	{/if}
</IdentifyDialog>

<style>
	.aside {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 10px;
		padding-top: 16px;
		border-top: 1px solid var(--line-soft);
		font-size: var(--fs-sm);
	}
</style>
