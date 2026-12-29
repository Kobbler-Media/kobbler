<script lang="ts">
	import { scanLivetvTuner, syncLivetvGuide } from '#lib/api/livetv.js';
	import type { LivetvTuner } from '#lib/api/types.js';
	import MoreMenu from '#lib/manage/MoreMenu.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import { toasts, SettingRow } from '@koblibs/ui';
	import RemoveTuner from './RemoveTuner.svelte';
	import { tunerMeta, tunerName } from './tuners.js';

	let { tuners }: { tuners: LivetvTuner[] } = $props();

	let busy = $state<string | null>(null);
	let removing = $state<LivetvTuner | null>(null);

	async function act(t: LivetvTuner, run: () => Promise<unknown>, ok: string, fail: string) {
		busy = t.id;
		try {
			await run();
			toasts.show(ok);
		} catch (e) {
			toasts.error(fail, e);
		} finally {
			busy = null;
		}
	}
</script>

{#each tuners as t (t.id)}
	<SettingRow label={tunerName(t)} help={joinMeta(...tunerMeta(t))}>
		<MoreMenu label="More for {tunerName(t)}" disabled={busy === t.id}>
			<button
				role="menuitem"
				onclick={() =>
					act(
						t,
						() => scanLivetvTuner(t.id),
						`Scanning channels on ${tunerName(t)}`,
						'Could not start the channel scan'
					)}
			>
				Rescan channels
			</button>
			<button
				role="menuitem"
				onclick={() =>
					act(
						t,
						() => syncLivetvGuide(t.id),
						`Syncing the guide from ${tunerName(t)}`,
						'Could not start the guide sync'
					)}
			>
				Sync guide
			</button>
			<hr />
			<button role="menuitem" class="danger" onclick={() => (removing = t)}>Remove tuner</button>
		</MoreMenu>
	</SettingRow>
{:else}
	<SettingRow
		label="No tuners yet"
		help="Find an HDHomeRun on your network or add one by its address."
	/>
{/each}

{#if removing}<RemoveTuner tuner={removing} onClose={() => (removing = null)} />{/if}
