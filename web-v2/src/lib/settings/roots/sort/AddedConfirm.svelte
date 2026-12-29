<script lang="ts">
	import { Confirm } from '@koblibs/ui';
	import type { MediaRoot } from '#lib/api/types.js';
	import type { SortRow } from './inbox.js';
	import { addedWarning, type AddedAction } from './settled.js';

	let {
		what,
		rows,
		root,
		onclose,
		onconfirm
	}: {
		what: AddedAction;
		rows: SortRow[];
		root: MediaRoot;
		onclose: () => void;
		onconfirm: () => Promise<void>;
	} = $props();

	const warning = $derived(
		addedWarning(
			what,
			rows.filter((r) => r.kind === 'added').length,
			root.media_type,
			root.auto_add
		)
	);
</script>

<Confirm
	{...warning}
	confirmLabel={what === 'look' ? 'Look again' : 'Ignore'}
	danger={false}
	onCancel={onclose}
	onConfirm={onconfirm}
/>
