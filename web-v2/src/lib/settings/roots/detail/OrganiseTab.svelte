<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import {
		triggerWriteImages,
		triggerWriteSidecars,
		updateMediaRoot
	} from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { toasts, ActionRow, SectionCard, SettingRow, Switch } from '@koblibs/ui';
	import NamingEditor from './NamingEditor.svelte';
	import ReorganiseCard from './ReorganiseCard.svelte';

	let { root }: { root: MediaRoot } = $props();
	let busy = $state('');

	async function set(key: 'write_sidecars' | 'write_images', v: boolean) {
		busy = key;
		try {
			await updateMediaRoot(
				root.id,
				key === 'write_sidecars' ? { write_sidecars: v } : { write_images: v }
			);
			toasts.show(v ? 'Turned on' : 'Turned off');
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not change that setting', e);
		} finally {
			busy = '';
		}
	}
</script>

<NamingEditor {root} />
<ReorganiseCard {root} />

<SectionCard
	id="root-sidecars"
	title="Files next to your media"
	help="Other media apps read these to show the same titles and artwork."
>
	<SettingRow label="Write details files" help="Saves an NFO or metadata.json beside each title.">
		<Switch
			checked={root.write_sidecars}
			label="Write details files"
			disabled={busy === 'write_sidecars'}
			onchange={(v) => set('write_sidecars', v)}
		/>
	</SettingRow>
	{#if root.write_sidecars}
		<ActionRow
			label="Write details files now"
			help="Writes them for everything already in this folder."
			button="Write now"
			run={async () => {
				await triggerWriteSidecars(root.id);
				return 'Writing details files in the background.';
			}}
		/>
	{/if}
	<SettingRow label="Write artwork" help="Saves posters and backgrounds beside each title.">
		<Switch
			checked={root.write_images}
			label="Write artwork"
			disabled={busy === 'write_images'}
			onchange={(v) => set('write_images', v)}
		/>
	</SettingRow>
	{#if root.write_images}
		<ActionRow
			label="Write artwork now"
			help="Writes it for everything already in this folder."
			button="Write now"
			run={async () => {
				await triggerWriteImages(root.id);
				return 'Writing artwork in the background.';
			}}
		/>
	{/if}
</SectionCard>
