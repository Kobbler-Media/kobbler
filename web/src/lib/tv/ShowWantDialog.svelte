<script lang="ts">
	import { onMount } from 'svelte';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { KobloadQualityProfile, TvShow } from '#lib/api/index.js';
	import { autoWant, type ShowKind } from './kind.js';

	/** What to look for, set for several shows at once. Anything left alone stays as each show has it. */
	let {
		kind,
		shows,
		onClose,
		ondone
	}: { kind: ShowKind; shows: TvShow[]; onClose: () => void; ondone: () => void } = $props();

	const plural = (n: number) => `${n} ${kind.show}${n === 1 ? '' : 's'}`;
	let profiles = $state<KobloadQualityProfile[]>([]);
	let mode = $state('');
	let quality = $state('');
	let busy = $state(false);

	onMount(async () => {
		try {
			profiles = (await api.getKobloadQualityProfiles()).filter((p) => p.media_kind === 'tv');
		} catch {
			// Kobload isn't connected, so there's no quality to choose.
			profiles = [];
		}
	});

	async function save() {
		busy = true;
		try {
			await api.bulkUpdateTvShows(
				shows.map((s) => s.id),
				{
					...(mode ? { auto_want_mode: mode } : {}),
					...(quality ? { quality_profile_id: quality === 'default' ? null : quality } : {})
				}
			);
			toasts.show(`Updated ${plural(shows.length)}`);
			onClose();
			ondone();
		} catch (e) {
			toasts.error(`Could not update those ${kind.show}s`, e);
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="What to look for" subtitle={plural(shows.length)} {onClose} width="440px" bottomSheet>
	<label>
		<span class="noun">{kind.episode}s</span>
		<select class="select" bind:value={mode} disabled={busy}>
			<option value="">Leave as it is</option>
			{#each autoWant(kind) as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
		</select>
	</label>
	{#if profiles.length}
		<label>
			<span>Quality</span>
			<select class="select" bind:value={quality} disabled={busy}>
				<option value="">Leave as it is</option>
				<option value="default">Default</option>
				{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
			</select>
		</label>
	{/if}
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose} disabled={busy}>Cancel</button>
		<button class="btn btn-primary" onclick={save} disabled={busy || (!mode && !quality)}>
			Save
		</button>
	{/snippet}
</Modal>

<style>
	.noun {
		text-transform: capitalize;
	}
	label {
		display: grid;
		grid-template-columns: 90px 1fr;
		align-items: center;
		gap: 12px;
		margin-bottom: 12px;
	}
</style>
