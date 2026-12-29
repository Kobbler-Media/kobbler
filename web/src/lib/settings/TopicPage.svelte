<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { flash } from '@koblibs/ui';
	import NestedPage from '#lib/ui/NestedPage.svelte';
	import { sectionDef } from './fields.js';

	let {
		id,
		actions,
		footer,
		children
	}: { id: string; actions?: Snippet; footer?: Snippet; children: Snippet } = $props();

	const def = $derived(sectionDef(id));

	$effect(() => {
		const find = page.url.searchParams.get('find');
		if (!find) return;
		let stop: (() => void) | undefined;
		void tick().then(() => {
			const el = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(find)}"]`);
			if (el) stop = flash(el);
		});
		return () => stop?.();
	});
</script>

<NestedPage title={def.title} help={def.help} section="Settings" {actions} {footer}>
	{@render children()}
</NestedPage>
