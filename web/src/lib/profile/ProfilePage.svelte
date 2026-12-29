<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { link } from '#lib/shell/link.js';
	import NestedPage from '#lib/ui/NestedPage.svelte';
	import { profileSection } from './pages.js';

	let {
		id,
		actions,
		plain = false,
		children
	}: {
		/** Its entry in the settings catalogue, for the title and help. */
		id: string;
		actions?: Snippet;
		plain?: boolean;
		children: Snippet;
	} = $props();

	const def = $derived(profileSection(id));
</script>

<div class="page">
	<a class="up" href={link('/profile')}><ChevronLeft size={18} /> Your profile</a>
	<NestedPage title={def.title} help={def.help} section="Your profile" {actions} {plain}>
		{@render children()}
	</NestedPage>
</div>

<style>
	.page {
		max-width: 1000px;
	}
	.up {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		color: var(--text-lo);
		font-weight: 600;
	}
	.up:hover {
		color: var(--text-hi);
	}
</style>
