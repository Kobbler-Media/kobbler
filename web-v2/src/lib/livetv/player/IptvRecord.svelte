<script lang="ts">
	import { toasts } from '@koblibs/ui';
	import { onDestroy } from 'svelte';
	import { recordIptvNow } from './iptvRecord.js';
	import RecordControl from './RecordControl.svelte';

	let { channelId }: { channelId: string } = $props();

	let busy = $state(false);
	let recording = $state(false);
	let over: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(over));

	async function record() {
		busy = true;
		try {
			const p = await recordIptvNow(channelId);
			if (p) {
				recording = true;
				over = setTimeout(() => (recording = false), p.end - Date.now());
				toasts.show(`Recording ${p.title}`);
			} else {
				toasts.show('The guide has nothing on now. Record a time slot from the channel page.');
			}
		} catch (e) {
			toasts.error('Could not start that recording', e);
		} finally {
			busy = false;
		}
	}
</script>

<RecordControl {recording} {busy} title="Record this programme" onclick={record} />
