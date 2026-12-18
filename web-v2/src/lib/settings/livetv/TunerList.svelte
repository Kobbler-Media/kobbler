<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { deleteLivetvTuner, scanLivetvTuner, syncLivetvGuide } from '#lib/api/livetv.js';
	import type { LivetvTuner } from '#lib/api/types.js';
	import MoreMenu from '#lib/manage/MoreMenu.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import { toasts, Confirm, advanced, SettingRow } from '@koblibs/ui';
	import { conflictText, parseRemoveConflict, tunerMeta, tunerName } from './tuners.js';

	let { tuners }: { tuners: LivetvTuner[] } = $props();

	let busy = $state<string | null>(null);
	let removing = $state<LivetvTuner | null>(null);
	let conflict = $state<{ tuner: LivetvTuner; text: string } | null>(null);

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

	async function remove(t: LivetvTuner, force: boolean) {
		try {
			await deleteLivetvTuner(t.id, force);
			await invalidateAll();
			toasts.show(`Removed ${tunerName(t)}`);
		} catch (e) {
			if (!force && e instanceof ApiError && e.status === 409) {
				conflict = { tuner: t, text: conflictText(tunerName(t), parseRemoveConflict(e.message)) };
				return;
			}
			toasts.error(`Could not remove ${tunerName(t)}`, e);
		} finally {
			removing = null;
			if (force) conflict = null;
		}
	}
</script>

{#each tuners as t (t.id)}
	<SettingRow label={tunerName(t)} help={joinMeta(...tunerMeta(t, advanced.on))}>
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

{#if removing}
	{@const t = removing}
	<Confirm
		title="Remove {tunerName(t)}?"
		message="Its channels leave the guide. You can add the tuner again later, but channel choices start over."
		confirmLabel="Remove tuner"
		onCancel={() => (removing = null)}
		onConfirm={() => remove(t, false)}
	/>
{/if}

{#if conflict}
	{@const c = conflict}
	<Confirm
		title="Remove the tuner and its recordings?"
		message={c.text}
		confirmLabel="Remove with recordings"
		onCancel={() => (conflict = null)}
		onConfirm={() => remove(c.tuner, true)}
	/>
{/if}
