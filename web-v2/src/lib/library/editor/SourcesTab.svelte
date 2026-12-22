<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import type { Match, TitleAdapter } from './adapter.js';
	import { plural } from './adapter.js';
	import MatchCard from './MatchCard.svelte';
	import SourceRow from './SourceRow.svelte';
	import { COMBINE, CURRENT, compareRows, useAll, type Source, type Values } from './sources.js';

	let {
		adapter,
		matches = $bindable(),
		ticked = $bindable(),
		form = $bindable(),
		credits = $bindable(),
		original,
		loading,
		failed,
		missing,
		asked,
		error
	}: {
		adapter: TitleAdapter;
		matches: Match[];
		ticked: string[];
		form: Values;
		credits: string;
		original: Values;
		loading: boolean;
		failed: string[];
		missing: string[];
		asked: number;
		error: string;
	} = $props();

	const used = $derived(matches.filter((m) => ticked.includes(m.provider)));
	const sources = $derived<Source[]>(
		used.map((m) => ({ id: m.provider, label: m.label, values: m.values }))
	);
	const cmp = $derived(compareRows(adapter.compare, original, sources));
	const withCredits = $derived(
		adapter.credits
			? used.filter((m) => m.credits && (m.credits.cast.length || m.credits.crew.length))
			: []
	);
	const ownCredits = $derived(
		adapter.credits ? (adapter.credits.cast?.length ?? 0) + (adapter.credits.crew?.length ?? 0) : 0
	);

	function toggle(p: string) {
		ticked = ticked.includes(p) ? ticked.filter((x) => x !== p) : [...ticked, p];
		if (!ticked.includes(credits) && credits !== CURRENT && credits !== COMBINE) credits = CURRENT;
	}

	async function replace(provider: string, id: string) {
		const m = await adapter.pick(provider, id);
		matches = matches.map((x) => (x.provider === provider ? m : x));
		if (!ticked.includes(provider)) ticked = [...ticked, provider];
	}

	const creditLine = (m: Match) => {
		const c = m.credits!;
		const names = c.cast.slice(0, 3).map((p) => p.name);
		return (
			[
				plural(c.cast.length, 'in the cast', 'in the cast'),
				c.crew.length ? `${c.crew.length} crew` : ''
			]
				.filter(Boolean)
				.join(', ') + (names.length ? `: ${names.join(', ')}` : '')
		);
	};
</script>

<div class="sources">
	<section class="matches" aria-labelledby="src-matches">
		<h3 id="src-matches">Matches</h3>
		<p class="muted small">
			{adapter.matchHelp ??
				'Tick the right match from each source. Ticked ones feed the choices here and get linked when you save, so later refreshes pull from them.'}
		</p>
		{#if loading}
			<p class="muted" role="status">
				Asking {asked || 'each'}
				{asked === 1 ? 'source' : 'sources'} about {adapter.title}…
			</p>
		{:else if error}
			<p class="err" role="alert">{error}</p>
		{:else if !matches.length}
			<p class="muted">
				{asked
					? `No source found anything called ${adapter.title}.`
					: 'No metadata source is turned on. Turn one on in Settings, under Metadata.'}
			</p>
		{/if}
		{#each matches as m (m.provider)}
			<MatchCard
				match={m}
				ticked={ticked.includes(m.provider)}
				posterRatio={adapter.posterRatio}
				ontoggle={() => toggle(m.provider)}
				search={(q) => adapter.candidates(m.provider, q)}
				onpick={(c) => replace(m.provider, c.id)}
			/>
		{/each}
		{#if failed.length}<p class="note" role="status">Could not reach {failed.join(', ')}.</p>{/if}
		{#if missing.length}<p class="note">
				{missing.join(', ')} found nothing called {adapter.title}.
			</p>{/if}
	</section>

	<section class="keep" aria-labelledby="src-keep">
		<div class="keep-head">
			<h3 id="src-keep">Choose what to keep</h3>
			{#if used.length}
				<div class="quick">
					<button
						type="button"
						class="btn btn-ghost btn-sm"
						onclick={() => ((form = { ...form, ...original }), (credits = CURRENT))}
					>
						Keep all of mine
					</button>
					{#each used as m (m.provider)}
						<button
							type="button"
							class="btn btn-ghost btn-sm"
							onclick={() =>
								(form = useAll(adapter.compare, form, {
									id: m.provider,
									label: m.label,
									values: m.values
								}))}
						>
							Use all from {m.label}
						</button>
					{/each}
				</div>
			{/if}
		</div>
		{#if cmp.same.length}
			<p class="same">
				<Check size={16} strokeWidth={3} aria-hidden="true" /><span>
					<b>Same everywhere:</b>
					{cmp.same.map((f) => f.label).join(', ')}
				</span>
			</p>
		{/if}
		{#if !used.length && !loading}
			<p class="empty">Tick a match to compare it with what you have.</p>
		{:else if used.length && !cmp.rows.length && !withCredits.length}
			<p class="muted">Every ticked source agrees with what is here already.</p>
		{/if}
		{#each cmp.rows as spec (spec.key)}
			<SourceRow {spec} {original} {sources} bind:form artRatio={adapter.posterRatio} />
		{/each}
		{#if withCredits.length}
			<div class="credits">
				<label class="name" for="src-credits">
					Cast and crew{#if credits !== CURRENT}<span class="tag">Will change</span>{/if}
				</label>
				<select id="src-credits" class="select" bind:value={credits}>
					<option value={CURRENT}>
						Yours ({ownCredits}
						{ownCredits === 1 ? 'person' : 'people'})
					</option>
					{#each withCredits as m (m.provider)}<option value={m.provider}>{m.label}</option>{/each}
					<option value={COMBINE}>
						Yours plus {withCredits.map((m) => m.label).join(' and ')}
					</option>
				</select>
				<p class="preview">
					{#if credits === CURRENT}
						Keeps the people credited now.
					{:else if credits === COMBINE}
						Keeps everyone credited now and adds the people {withCredits
							.map((m) => m.label)
							.join(' and ')} list.
					{:else}
						{const m = $derived(withCredits.find((x) => x.provider === credits))}
						{m ? `Replaced with ${m.label}: ${creditLine(m)}` : ''}
					{/if}
				</p>
			</div>
		{/if}
	</section>
</div>

<style>
	.sources {
		display: grid;
		grid-template-columns: minmax(260px, 320px) minmax(0, 1fr);
		gap: 28px;
		align-items: start;
	}
	h3 {
		margin: 0;
		font-size: var(--fs-lg);
	}
	.matches {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.small {
		font-size: var(--fs-sm);
		margin: 0;
		line-height: 1.5;
	}
	.note {
		margin: 0;
		font-size: var(--fs-sm);
		color: var(--warn);
	}
	.err {
		color: var(--err);
	}
	.keep {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.keep-head {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		justify-content: space-between;
	}
	.quick {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.same {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		margin: 4px 0;
		padding: 12px 14px;
		border-radius: var(--r3);
		background: var(--elev1);
		font-size: var(--fs-sm);
		color: var(--text-md);
		line-height: 1.5;
	}
	.same :global(svg) {
		flex: none;
		color: var(--ok);
		margin-top: 2px;
	}
	.same b {
		color: var(--text-hi);
		font-weight: 600;
	}
	.empty {
		padding: 40px 24px;
		border-radius: var(--r3);
		border: 1px dashed var(--line);
		text-align: center;
		color: var(--text-md);
	}
	.credits {
		display: grid;
		grid-template-columns: minmax(120px, 170px) minmax(150px, 210px) minmax(0, 1fr);
		gap: 8px 16px;
		align-items: center;
		padding: 12px 0;
		border-top: 1px solid var(--line-soft);
	}
	.name {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-weight: 600;
	}
	.tag {
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--action);
	}
	.preview {
		margin: 0;
		color: var(--text-md);
		font-size: var(--fs-sm);
		line-height: 1.5;
	}
	@media (max-width: 899px) {
		.sources {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 699px) {
		.credits {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		}
		.preview {
			grid-column: 1 / -1;
		}
	}
</style>
