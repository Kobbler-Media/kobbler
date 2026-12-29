<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import {
		assignCastLines,
		getCastCharacterLines,
		mergeCastCharacters,
		updateCastCharacter
	} from '#lib/api/cast.js';
	import type { BookCast, BookCastCharacter, BookCastCharacterLine } from '#lib/api/types.js';
	import { act } from './castAct.js';
	import { bibleText, speakerHue } from './castCharacter.js';
	import CastCharacterEdit from './CastCharacterEdit.svelte';
	import CastFindPicker from './CastFindPicker.svelte';
	import { GROUPS, groupOf, initials, voiceLabel } from './castRoster.js';
	import { lineKey } from './castSuggest.js';
	import { chapterName } from './castTriage.js';
	import CastVoiceStep from './CastVoiceStep.svelte';

	interface Props {
		bookId: string;
		character: BookCastCharacter;
		cast: BookCast;
		onChanged: () => void;
		onReadAll: () => void;
		onMerged: (intoId: string) => void;
	}

	let { bookId, character: c, cast, onChanged, onReadAll, onMerged }: Props = $props();

	const SHOWN = 3;
	let lines = $state<BookCastCharacterLine[]>([]);
	let busy = $state(false);
	let naming = $state(false);
	let newName = $state('');
	let open = $state<'voice' | 'edit' | 'merge' | null>(null);
	let reassigning = $state<string | null>(null);
	let mergeInto = $state<BookCastCharacter | null>(null);

	const group = $derived(GROUPS.find((g) => g.id === groupOf(c))?.title ?? 'Narrator');
	const others = $derived(cast.characters.filter((o) => o.id !== c.id && !o.narrator));
	const traits = $derived(
		(['gender', 'age', 'accent'] as const)
			.map((f) => bibleText(c, f))
			.filter((t): t is string => t !== null)
	);
	const personality = $derived(bibleText(c, 'personality'));
	const count = (n: number) => (n === 1 ? '1 line' : `${n.toLocaleString()} lines`);

	$effect(() => {
		const id = c.id;
		void c.line_count;
		open = null;
		naming = false;
		mergeInto = null;
		getCastCharacterLines(bookId, id)
			.then((r) => (lines = r.lines.slice(0, SHOWN)))
			.catch(() => (lines = []));
	});

	async function run(
		work: () => Promise<unknown>,
		failed: string,
		done?: string
	): Promise<boolean> {
		busy = true;
		const ok = await act(work, failed, done);
		busy = false;
		if (ok) onChanged();
		return ok;
	}

	function setAliases(aliases: string[]) {
		void run(() => updateCastCharacter(bookId, c.id, { aliases }), 'Could not change their names');
	}

	function addName() {
		const n = newName.trim();
		if (!n) return;
		setAliases([...c.aliases, n]);
		newName = '';
		naming = false;
	}

	function reassign(l: BookCastCharacterLine, to: string | null) {
		reassigning = null;
		void run(
			() =>
				assignCastLines(bookId, [
					{ segment_index: l.segment_index, span_start: l.span_start, character_id: to }
				]),
			'Could not move the line',
			'Line moved'
		);
	}

	async function merge(into: BookCastCharacter) {
		if (
			await run(
				() => mergeCastCharacters(bookId, into.id, c.id),
				'Could not merge them',
				`${c.name} is now part of ${into.name}`
			)
		)
			onMerged(into.id);
	}
</script>

<section class="detail" aria-label={c.name} style:--hue={speakerHue(c.id)}>
	<header>
		<span class="avatar" aria-hidden="true">{initials(c.name)}</span>
		<div class="title">
			<h3>{c.name}</h3>
			<span class="meta">
				{group} · {count(c.line_count)}{c.first_chapter !== null
					? ` · First speaks in chapter ${c.first_chapter + 1}`
					: ''}
			</span>
		</div>
	</header>

	{#if traits.length || personality}
		<div class="about">
			{#if traits.length}<ul class="traits">
					{#each traits as t, i (i)}<li>{t}</li>{/each}
				</ul>{/if}
			{#if personality}<p>{personality}</p>{/if}
		</div>
	{/if}

	<div class="block">
		<span class="label">Also called</span>
		<div class="chips">
			{#each c.aliases as a (a)}
				<span class="alias">
					{a}
					<button
						type="button"
						class="x"
						aria-label="Remove the name {a}"
						disabled={busy}
						onclick={() => setAliases(c.aliases.filter((x) => x !== a))}
					>
						<X size={12} strokeWidth={2.5} />
					</button>
				</span>
			{/each}
			{#if naming}
				<input
					class="input name"
					placeholder="Another name"
					aria-label="Another name"
					bind:value={newName}
					onkeydown={(e) => {
						if (e.key === 'Enter') addName();
						else if (e.key === 'Escape') naming = false;
					}}
				/>
				<button
					type="button"
					class="btn btn-quiet btn-sm"
					disabled={busy || !newName.trim()}
					onclick={addName}
				>
					Add
				</button>
			{:else}
				<button type="button" class="add" onclick={() => (naming = true)}>Add a name</button>
			{/if}
		</div>
	</div>

	<div class="voice">
		<span class="vtext">
			<span class="vname">{voiceLabel(c)}</span>
			{#if c.voices[0]?.description && !c.generic}<span class="vdesc">
					{c.voices[0].description}
				</span>{/if}
		</span>
		{#if c.generic}
			<button
				type="button"
				class="link"
				disabled={busy}
				onclick={() =>
					run(
						() => updateCastCharacter(bookId, c.id, { generic: false }),
						'Could not give them a voice'
					)}
			>
				Give a voice
			</button>
		{:else if c.voices.length}
			<button
				type="button"
				class="link"
				aria-expanded={open === 'voice'}
				onclick={() => (open = open === 'voice' ? null : 'voice')}
			>
				{open === 'voice' ? 'Close' : 'Change'}
			</button>
		{/if}
	</div>
	{#if open === 'voice'}
		{#each c.voices as v (v.from_chapter)}
			<CastVoiceStep {bookId} character={c} voice={v} presets={cast.presets} {onChanged} />
		{/each}
	{/if}

	{#if c.line_count > 0}
		<div class="block">
			<div class="lhead">
				<span class="strong">Lines in the book</span>
				<span class="label">Tap Someone else on any that are not theirs</span>
			</div>
			{#each lines as l (lineKey(l))}
				<div class="line">
					<div class="lrow">
						<span class="ch">{chapterName(l.chapter_index, l.chapter_title)}</span>
						<button
							type="button"
							class="small"
							aria-expanded={reassigning === lineKey(l)}
							onclick={() => (reassigning = reassigning === lineKey(l) ? null : lineKey(l))}
						>
							Someone else
						</button>
					</div>
					<p class="q"><span>“{l.text ?? ''}”</span></p>
					{#if reassigning === lineKey(l)}
						<div class="pick">
							<CastFindPicker
								characters={others}
								autofocus
								disabled={busy}
								onPick={(o) => reassign(l, o.id)}
							/>
							<button
								type="button"
								class="btn btn-ghost btn-sm"
								disabled={busy}
								onclick={() => reassign(l, null)}
							>
								The narrator
							</button>
						</div>
					{/if}
				</div>
			{/each}
			<button type="button" class="btn btn-quiet" onclick={onReadAll}>
				Read all {count(c.line_count)}
			</button>
		</div>
	{/if}

	{#if open === 'merge'}
		<div class="block">
			{#if mergeInto}
				{const into = $derived(mergeInto)}
				<p>Fold {c.name}'s {count(c.line_count)} and names into <strong>{into.name}</strong>?</p>
				<div class="acts">
					<button
						type="button"
						class="btn btn-primary btn-sm"
						disabled={busy}
						onclick={() => merge(into)}
					>
						Merge
					</button>
					<button type="button" class="btn btn-ghost btn-sm" onclick={() => (mergeInto = null)}>
						Back
					</button>
				</div>
			{:else}
				<span class="label">Who else is {c.name}?</span>
				<CastFindPicker characters={others} autofocus onPick={(o) => (mergeInto = o)} />
			{/if}
		</div>
	{:else if open === 'edit'}
		<CastCharacterEdit
			{bookId}
			character={c}
			others={cast.characters}
			{onChanged}
			onClose={() => (open = null)}
		/>
	{/if}

	{#if !c.narrator}
		<footer>
			<button
				type="button"
				class="ghost"
				aria-expanded={open === 'merge'}
				onclick={() => (open = open === 'merge' ? null : 'merge')}
			>
				Same person as...
			</button>
			{#if c.line_count > 1}<button type="button" class="ghost" onclick={onReadAll}>
					Split into two
				</button>{/if}
			<button
				type="button"
				class="ghost"
				aria-expanded={open === 'edit'}
				onclick={() => (open = open === 'edit' ? null : 'edit')}
			>
				Edit details
			</button>
		</footer>
	{/if}
</section>

<style>
	.detail {
		--hue: 0;
		display: flex;
		flex-direction: column;
		gap: 18px;
		min-width: 0;
	}
	header {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.avatar {
		display: grid;
		place-items: center;
		flex: none;
		width: 60px;
		height: 60px;
		border-radius: 50%;
		background: color-mix(in srgb, hsl(var(--hue) 70% 55%) 33%, transparent);
		border: 2px solid hsl(var(--hue) 70% 55%);
		font-family: var(--font-display);
		font-size: var(--fs-xl);
		font-weight: 700;
	}
	.title {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	h3 {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
		overflow-wrap: anywhere;
	}
	.meta,
	.label {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.label {
		font-weight: 600;
	}
	.about {
		display: flex;
		flex-direction: column;
		gap: 8px;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.traits {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.traits li {
		padding: 3px 10px;
		border-radius: var(--pill);
		background: var(--elev2);
		font-size: var(--fs-xs);
		text-transform: capitalize;
	}
	.block {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.chips {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
		align-items: center;
	}
	.alias {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		min-height: 34px;
		padding: 0 2px 0 12px;
		border-radius: var(--pill);
		background: var(--elev2);
		font-size: var(--fs-sm);
	}
	.x {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		color: var(--text-lo);
	}
	.x:hover:not(:disabled) {
		background: var(--elev3);
		color: var(--text-hi);
	}
	.add {
		min-height: 34px;
		padding: 0 12px;
		border-radius: var(--pill);
		border: 1px dashed var(--line);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
	}
	.name {
		width: 180px;
		min-height: 36px;
	}
	.voice {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 14px;
		border-radius: var(--r2);
		background: var(--elev2);
	}
	.vtext {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1;
		min-width: 0;
	}
	.vname {
		font-weight: 600;
	}
	.vdesc {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.link {
		flex: none;
		min-height: 40px;
		padding: 0 12px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--action);
	}
	.lhead {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.strong {
		font-weight: 600;
	}
	.line {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 12px 14px;
		border-radius: var(--r2);
		border: 1px solid var(--line-soft);
	}
	.lrow {
		display: flex;
		align-items: center;
	}
	.ch {
		flex: 1;
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--text-lo);
	}
	.small {
		min-height: 36px;
		padding: 0 10px;
		border-radius: var(--pill);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
	}
	.small:hover,
	.ghost:hover {
		background: var(--elev2);
	}
	.q {
		font-family: Georgia, 'Iowan Old Style', serif;
		font-size: 15px;
		line-height: 1.6;
	}
	.q span {
		padding: 1px 2px;
		border-radius: 3px;
		background: color-mix(in srgb, hsl(var(--hue) 70% 55%) 18%, transparent);
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}
	.pick {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
	}
	.pick > :global(.find) {
		align-self: stretch;
	}
	.acts {
		display: flex;
		gap: 8px;
	}
	footer {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
		padding-top: 12px;
		border-top: 1px solid var(--line-soft);
	}
	.ghost {
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--text-md);
	}
</style>
