<script lang="ts">
	import { SearchSelect } from '@koblibs/ui';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import type { MoveTarget } from './castSuggest.js';

	interface Props {
		count: number;
		speakers: BookCastCharacter[];
		busy: boolean;
		onMove: (to: MoveTarget) => Promise<boolean>;
		onClear: () => void;
	}

	let { count, speakers, busy, onMove, onClear }: Props = $props();

	let to = $state('');
	let name = $state('');
	const items = $derived(
		speakers.map((c) => ({
			value: c.id,
			label: c.name,
			description: c.aliases.length > 0 ? c.aliases.join(', ') : undefined
		}))
	);

	async function move() {
		if (await onMove(to ? { id: to } : { name: name.trim() })) to = name = '';
	}
</script>

<div class="move">
	<span>Move {count === 1 ? '1 line' : `${count} lines`} to</span>
	<div class="pick">
		<SearchSelect {items} bind:value={to} placeholder="Someone in the cast…" disabled={busy} />
	</div>
	{#if !to}
		<span class="muted">or</span>
		<input
			class="input name"
			bind:value={name}
			placeholder="A new character's name"
			aria-label="A new character's name"
		/>
	{/if}
	<button
		type="button"
		class="btn btn-primary btn-sm"
		disabled={busy || (!to && !name.trim())}
		onclick={move}
	>
		Move
	</button>
	<button type="button" class="btn btn-quiet btn-sm" onclick={onClear}>Clear</button>
</div>

<style>
	.move {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		padding: 10px 14px;
		border: 1px solid var(--action);
		border-radius: var(--r2);
		font-size: var(--fs-sm);
	}
	.pick {
		flex: 1 1 220px;
		max-width: 320px;
	}
	.name {
		flex: 1 1 200px;
		width: auto;
		max-width: 280px;
	}
</style>
