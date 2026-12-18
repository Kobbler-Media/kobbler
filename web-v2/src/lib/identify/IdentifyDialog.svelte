<script lang="ts">
	import { Modal } from '@koblibs/ui';
	import type { ComponentProps } from 'svelte';
	import Identify from './Identify.svelte';

	let {
		title = 'Find the right title',
		onClose,
		...rest
	}: { title?: string; onClose: () => void } & ComponentProps<typeof Identify> = $props();
</script>

<Modal {title} {onClose} width="1120px" sheet>
	<Identify {...rest} />
</Modal>
