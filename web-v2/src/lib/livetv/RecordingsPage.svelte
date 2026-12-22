<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { Confirm, toasts } from '@koblibs/ui';
	import RecordingsHeader from './RecordingsHeader.svelte';
	import AdBreaksDialog from './AdBreaksDialog.svelte';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { removeCopy, removeRecording } from './removeRecording.js';
	import type { RecRow } from './recordings.js';

	let {
		current,
		tools,
		children
	}: {
		current: 'recorded' | 'scheduled';
		tools?: Snippet;
		children: Snippet<
			[{ now: number; remove: (r: RecRow) => void; adbreaks: (r: RecRow) => void }]
		>;
	} = $props();

	let now = $state(Date.now());
	let removing = $state<RecRow | null>(null);
	let breaks = $state<RecRow | null>(null);
	const tick = setInterval(() => (now = Date.now()), 30_000);
	const refresh = () => void invalidateAll();
	onMount(() => {
		onDebounced('livetv_recording_updated', refresh);
		onDebounced('livetv_lease_changed', refresh);
	});
	onDestroy(() => {
		clearInterval(tick);
		off('livetv_recording_updated', refresh);
		off('livetv_lease_changed', refresh);
	});
	const copy = $derived(removing ? removeCopy(removing) : null);
</script>

<RecordingsHeader {current} {tools} />
<div class="page body">
	{@render children({ now, remove: (r) => (removing = r), adbreaks: (r) => (breaks = r) })}
</div>

{#if removing && copy}
	{const r = $derived(removing)}
	<Confirm
		title={copy.title}
		message={copy.message}
		confirmLabel={copy.confirmLabel}
		onCancel={() => (removing = null)}
		onConfirm={async () => {
			await removeRecording(r);
			removing = null;
			toasts.show(copy.done);
			await invalidateAll();
		}}
	/>
{/if}
{#if breaks}
	<AdBreaksDialog
		recordingId={breaks.id}
		title={breaks.title}
		length={breaks.durationS}
		onClose={() => (breaks = null)}
		onchanged={refresh}
	/>
{/if}

<style>
	.body {
		padding-top: 8px;
	}
</style>
