<script lang="ts">
	import { Confirm, toasts } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { rejectDownload } from '#lib/api/index.js';

	let {
		mediaType,
		entityId,
		onClose,
		onRejected
	}: {
		mediaType: 'movie' | 'tv_episode';
		entityId: string;
		onClose: () => void;
		/** Where another release is picked. */
		onRejected: () => void;
	} = $props();
</script>

<Confirm
	title="Reject this download?"
	message="The release is remembered as bad so it isn't grabbed again. Then pick another release."
	confirmLabel="Reject"
	danger={false}
	onCancel={onClose}
	onConfirm={async () => {
		await rejectDownload(mediaType, entityId);
		onClose();
		toasts.show('Download rejected');
		onRejected();
		await invalidateAll();
	}}
/>
