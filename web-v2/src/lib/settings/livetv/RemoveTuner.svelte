<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { LivetvTuner } from '#lib/api/types.js';
	import { Confirm, toasts } from '@koblibs/ui';
	import { removeTuner } from './removeTuner.js';
	import { tunerName } from './tuners.js';

	let { tuner, onClose }: { tuner: LivetvTuner; onClose: () => void } = $props();

	let losses = $state<string | null>(null);

	async function remove(force: boolean) {
		try {
			losses = await removeTuner(tuner, force);
			if (losses) return;
			toasts.show(`Removed ${tunerName(tuner)}`);
			await invalidateAll();
		} catch (e) {
			toasts.error(`Could not remove ${tunerName(tuner)}`, e);
		}
		onClose();
	}
</script>

{#if losses}
	<Confirm
		title="Remove the tuner and its recordings?"
		message={losses}
		confirmLabel="Remove with recordings"
		onCancel={onClose}
		onConfirm={() => remove(true)}
	/>
{:else}
	<Confirm
		title="Remove {tunerName(tuner)}?"
		message="Its channels leave the guide. You can add the tuner again later, but channel choices start over."
		confirmLabel="Remove tuner"
		onCancel={onClose}
		onConfirm={() => remove(false)}
	/>
{/if}
