<script lang="ts">
	import type { Snippet } from 'svelte';
	import LiveHeader from './LiveHeader.svelte';
	import { link } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { current, tools }: { current: 'recorded' | 'scheduled' | 'rules'; tools?: Snippet } =
		$props();
	const tabs = $derived([
		{ id: 'recorded', label: 'Recorded', href: link('/livetv/recordings') },
		{ id: 'scheduled', label: 'Scheduled', href: link('/livetv/recordings/scheduled') },
		...(auth.canManage
			? [{ id: 'rules', label: 'Series rules', href: link('/livetv/recordings/rules') }]
			: [])
	]);
</script>

<LiveHeader title="Recordings" current="recordings" {tools}>
	{#snippet section()}
		{#each tabs as t (t.id)}
			<a
				href={t.href}
				class={{ on: t.id === current }}
				aria-current={t.id === current ? 'page' : undefined}
			>
				{t.label}
			</a>
		{/each}
	{/snippet}
</LiveHeader>
