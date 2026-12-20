<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { link } from '#lib/shell/link.js';
	import { profilePage, profileSection } from './pages.js';

	/** A row of the profile that opens its own page, with what it holds right now. */
	let { id, state }: { id: string; state: Promise<string> | string } = $props();
</script>

<a href={link(profilePage(id))}>
	<span class="label">{profileSection(id).title}</span>
	<span class="state">{#await state then s}{s}{:catch}Could not be checked{/await}</span>
	<ChevronRight size={18} />
</a>

<style>
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
		color: var(--text-lo);
	}
	a:first-child {
		border-top: 0;
	}
	a:hover .label {
		color: var(--action);
	}
	.label {
		flex: 1 0 auto;
		font-weight: 600;
		color: var(--text-hi);
	}
	.state {
		min-width: 0;
		font-size: var(--fs-sm);
		text-align: right;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
