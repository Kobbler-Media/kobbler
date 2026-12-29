<script lang="ts">
	import { Confirm, toasts } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { replaceFile } from '#lib/api/index.js';

	let {
		mediaType,
		entityId,
		fileId,
		onClose
	}: {
		mediaType: 'movie' | 'tv_episode';
		entityId: string;
		fileId: string;
		onClose: () => void;
	} = $props();
</script>

<Confirm
	title="Replace this file?"
	message="The file is deleted, this release is remembered as bad, and kobbler searches for a different one."
	confirmLabel="Replace file"
	onCancel={onClose}
	onConfirm={async () => {
		await replaceFile(mediaType, entityId, fileId);
		onClose();
		toasts.show('File removed. Searching for a replacement.');
		await invalidateAll();
	}}
/>
