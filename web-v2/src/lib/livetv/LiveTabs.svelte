<script lang="ts">
	import SectionTabs from './SectionTabs.svelte';
	import { link } from '#lib/shell/link.js';

	let { current, tuner }: { current: 'guide' | 'on-now' | 'channels'; tuner: boolean } = $props();

	const tabs = $derived([
		{ id: 'guide', label: 'Guide', href: link('/livetv') },
		...(tuner
			? [
					{ id: 'on-now', label: 'On now', href: link('/livetv/on-now') },
					{ id: 'channels', label: 'Channels', href: link('/livetv/channels') }
				]
			: [])
	]);
</script>

{#if tabs.length > 1}<SectionTabs {tabs} {current} label="Live TV sections" />{/if}
