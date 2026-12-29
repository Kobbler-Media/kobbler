<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import { onMount } from 'svelte';
	import * as api from '#lib/api/index.js';
	import type { WantedStatusResponse } from '#lib/api/types.js';
	import { stamp } from './time.js';

	let { id, onGrabbed }: { id: string; onGrabbed: () => void } = $props();
	let status = $state<WantedStatusResponse | null>(null);
	let error = $state('');
	let busy = $state(false);

	async function load() {
		error = '';
		try {
			status = await api.getWantedStatus(id);
		} catch (e) {
			error = errorText(e, 'Could not ask Kobload.');
		}
	}
	onMount(load);

	async function grab() {
		busy = true;
		try {
			await api.grabHeldMatch(id);
			onGrabbed();
			await load();
		} catch (e) {
			error = errorText(e, 'Could not grab it.');
		} finally {
			busy = false;
		}
	}

	const held = $derived(status?.matches.filter((m) => m.held && !m.rejected) ?? []);
</script>

<div class="matches">
	{#if error}
		<p class="err">{error}</p>
	{:else if !status}
		<p class="muted">Asking Kobload…</p>
	{:else if status.not_tracked || !status.pattern}
		<p class="muted">Kobload isn't watching for this yet. Search now to start.</p>
	{:else if status.matches.length === 0}
		<p class="muted">No releases have matched yet.</p>
	{:else}
		<ul>
			{#each status.matches as m (m.id)}
				<li class={{ dim: m.rejected }}>
					<span class="t">{m.release_title}</span>
					<span class="muted">
						{m.held
							? `Held${m.hold_until ? ` until ${stamp(m.hold_until)}` : ''}`
							: m.rejected
								? 'Rejected'
								: m.action} · score {Math.round(m.match_score)}
					</span>
				</li>
			{/each}
		</ul>
		{#if held.length}
			<button class="btn btn-quiet btn-sm" disabled={busy} onclick={grab}>
				Grab the held release now
			</button>
		{/if}
	{/if}
</div>

<style>
	.matches {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 6px;
		align-items: flex-start;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: flex;
		flex-direction: column;
	}
	.t {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		overflow-wrap: anywhere;
	}
	.dim {
		opacity: 0.6;
	}
	.err {
		color: var(--err);
	}
</style>
