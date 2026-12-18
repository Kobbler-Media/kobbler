<script lang="ts">
	import SectionTabs from './SectionTabs.svelte';
	import { link } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { current }: { current: 'recorded' | 'scheduled' | 'rules' } = $props();
	const tabs = $derived([
		{ id: 'recorded', label: 'Recorded', href: link('/livetv/recordings') },
		{ id: 'scheduled', label: 'Scheduled', href: link('/livetv/recordings/scheduled') },
		...(auth.canManage
			? [{ id: 'rules', label: 'Series rules', href: link('/livetv/recordings/rules') }]
			: [])
	]);
</script>

<SectionTabs {tabs} {current} label="Recordings sections" />
