<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Users from '@lucide/svelte/icons/users';
	import { approveAllCastVoices } from '#lib/api/cast.js';
	import type { BookCast } from '#lib/api/types.js';
	import { act } from './castAct.js';
	import { firstOpen, voiceSteps } from './castReview.js';
	import { percent } from './castSteps.js';
	import { isTyping } from './keys.js';
	import CastCharacterEdit from './CastCharacterEdit.svelte';
	import CastCharacterSummary from './CastCharacterSummary.svelte';
	import CastVoiceRail from './CastVoiceRail.svelte';
	import CastVoiceStep from './CastVoiceStep.svelte';

	interface Props {
		bookId: string;
		cast: BookCast;
		onChanged: () => void;
		onDone: () => void;
	}

	let { bookId, cast, onChanged, onDone }: Props = $props();

	const steps = $derived(voiceSteps(cast.characters));
	let picked = $state<string | null>(null);
	let editing = $state(false);
	let approvingAll = $state(false);

	const at = $derived.by(() => {
		const i = steps.findIndex((s) => s.key === picked);
		if (i >= 0) return i;
		const open = firstOpen(steps, -1);
		return open >= 0 ? open : 0;
	});
	const current = $derived(steps[at]);
	const approvedCount = $derived(steps.filter((s) => s.approved).length);
	const allApproved = $derived(steps.length > 0 && approvedCount === steps.length);
	const nextOpen = $derived(firstOpen(steps, at));
	const currentKey = $derived(current?.key);

	$effect(() => {
		void currentKey;
		editing = false;
	});

	function select(i: number) {
		picked = steps[(i + steps.length) % steps.length]?.key ?? null;
	}

	function advance() {
		if (nextOpen >= 0 && nextOpen !== at) select(nextOpen);
	}

	async function approveAll() {
		approvingAll = true;
		if (
			await act(
				() => approveAllCastVoices(bookId),
				'Could not approve the voices',
				'Approving the remaining voices'
			)
		)
			onChanged();
		approvingAll = false;
	}

	function onKey(e: KeyboardEvent) {
		if (isTyping(e) || steps.length === 0) return;
		if (e.key === 'ArrowRight') select(at + 1);
		else if (e.key === 'ArrowLeft') select(at - 1);
		else return;
		e.preventDefault();
	}
</script>

<svelte:window onkeydown={onKey} />

<section class="voices">
	<header class="bar">
		<div class="progress">
			<span><strong>{approvedCount}</strong> of {steps.length} voices approved</span>
			<div class="meter"><span style:width="{percent(approvedCount, steps.length)}%"></span></div>
		</div>
		<span class="spacer"></span>
		{#if cast.approving}
			<span class="muted">Approving the rest… {cast.approving.progress ?? 0}%</span>
		{:else if !allApproved}
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={approvingAll}
				title="Approves every remaining voice with its default take, without auditioning"
				onclick={approveAll}
			>
				Approve the rest as they are
			</button>
		{:else}
			<button type="button" class="btn btn-primary" onclick={onDone}>
				Next: render the audiobook
			</button>
		{/if}
	</header>

	{#if current}
		<div class="layout">
			<CastVoiceRail {steps} {at} onSelect={select} />
			<div class="main">
				<div class="nav">
					<button
						type="button"
						class="icon-btn"
						onclick={() => select(at - 1)}
						aria-label="Previous voice"
					>
						<ChevronLeft size={20} />
					</button>
					<span class="muted">{at + 1} / {steps.length}</span>
					<button
						type="button"
						class="icon-btn"
						onclick={() => select(at + 1)}
						aria-label="Next voice"
					>
						<ChevronRight size={20} />
					</button>
					<span class="spacer"></span>
					{#if nextOpen >= 0 && nextOpen !== at}
						<button type="button" class="btn btn-quiet btn-sm" onclick={() => select(nextOpen)}>
							Next to approve
						</button>
					{/if}
				</div>
				<div class="card">
					<CastCharacterSummary character={current.character}>
						{#snippet actions()}
							<button
								type="button"
								class="btn btn-quiet btn-sm"
								aria-expanded={editing}
								onclick={() => (editing = !editing)}
							>
								{editing ? 'Close' : 'Edit character'}
							</button>
						{/snippet}
					</CastCharacterSummary>
					{#if current.sharedWith.length > 0}
						<p class="shared muted">
							<Users size={16} /> A shared voice for small parts; it also reads {current.sharedWith
								.map((c) => c.name)
								.join(', ')}.
						</p>
					{/if}
					{#if editing}
						<CastCharacterEdit
							{bookId}
							character={current.character}
							others={cast.characters}
							{onChanged}
							onClose={() => (editing = false)}
						/>
					{/if}
				</div>
				{#if current.voice}
					<CastVoiceStep
						{bookId}
						character={current.character}
						voice={current.voice}
						presets={cast.presets}
						{onChanged}
						onApproved={advance}
					/>
				{:else}
					<p class="muted">
						No voice has been designed for {current.character.name} yet. Rerun the cast pass from the
						menu to design one.
					</p>
				{/if}
			</div>
		</div>
	{:else}
		<p class="muted">Nobody in this cast needs a voice.</p>
	{/if}
</section>

<style>
	.voices {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.bar,
	.nav {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.progress {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
		min-width: 200px;
	}
	.meter {
		height: 4px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
	}
	.meter span {
		display: block;
		height: 100%;
		background: var(--ok);
		transition: width 0.3s;
	}
	.spacer {
		flex: 1;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(200px, 260px) minmax(0, 1fr);
		gap: 20px;
		align-items: start;
	}
	.main {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 18px 20px;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
	}
	.shared {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: var(--fs-sm);
	}
	@media (max-width: 860px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
		.card {
			padding: 14px;
		}
	}
</style>
