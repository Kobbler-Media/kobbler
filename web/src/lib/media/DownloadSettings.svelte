<script lang="ts">
	import { ManageCard } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { KobloadQualityProfile, MediaRoot } from '#lib/api/index.js';
	import { act } from '#lib/tv/act.js';
	import { profilesFor, rootsFor, type VideoKind } from './downloadChoices.js';
	import { list } from './fields.js';

	interface Choices {
		quality_profile_id: string | null;
		media_root_id: string | null;
		preferred_languages: string[] | null;
	}

	/** What a movie, show or league is downloaded as, and where it goes. */
	let {
		kind,
		title,
		save
	}: {
		kind: VideoKind;
		title: Choices;
		save: (change: Partial<Choices>) => Promise<unknown>;
	} = $props();

	let busy = $state(false);
	let allProfiles = $state.raw<KobloadQualityProfile[] | null>(null);
	let allRoots = $state.raw<MediaRoot[]>([]);
	let langs = $derived(title.preferred_languages?.join(', ') ?? '');
	const profiles = $derived(allProfiles && profilesFor(allProfiles, kind));
	const roots = $derived(rootsFor(allRoots, kind, title.media_root_id));

	$effect(() => {
		api.getKobloadQualityProfiles().then(
			(p) => (allProfiles = p),
			() => (allProfiles = null)
		);
		api.listMediaRoots().then(
			(r) => (allRoots = r),
			() => (allRoots = [])
		);
	});

	async function run(change: Partial<Choices>, done: string, failed: string) {
		busy = true;
		await act(() => save(change), done, failed);
		busy = false;
	}
</script>

<ManageCard title="Downloads">
	{#if profiles}
		<label class="row">
			<span>Quality profile</span>
			<select
				class="select narrow"
				value={title.quality_profile_id ?? ''}
				disabled={busy}
				onchange={(e) =>
					run(
						{ quality_profile_id: e.currentTarget.value || null },
						'Quality profile saved',
						'Could not save the quality profile'
					)}
			>
				<option value="">Default</option>
				{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
			</select>
		</label>
	{/if}
	{#if roots.length > 1}
		<label class="row">
			<span>Library folder</span>
			<select
				class="select narrow"
				value={title.media_root_id ?? ''}
				disabled={busy}
				onchange={(e) =>
					run(
						{ media_root_id: e.currentTarget.value || null },
						'Library folder saved',
						'Could not save the library folder'
					)}
			>
				<option value="">Default</option>
				{#each roots as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
			</select>
		</label>
	{/if}
	<form
		class="row"
		onsubmit={(e) => {
			e.preventDefault();
			const l = list(langs);
			void run(
				{ preferred_languages: l.length ? l : null },
				'Preferred languages saved',
				'Could not save languages'
			);
		}}
	>
		<label class="grow">
			<span class="muted small">Preferred audio languages</span><input
				class="input"
				bind:value={langs}
				placeholder="en, ja"
			/>
		</label>
		<button class="btn btn-quiet btn-sm" disabled={busy}>Save</button>
	</form>
</ManageCard>

<style>
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: var(--hit);
	}
	.grow {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.narrow {
		width: auto;
		max-width: 60%;
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
