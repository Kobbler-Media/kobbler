<script lang="ts">
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { getDiscoverSeason, type DiscoverEpisode } from '#lib/api/index.js';
	import { joinMeta, formatRuntime } from '#lib/media/format.js';
	import { listedSeasons, seasonLabel, type DiscoverSeason } from './discoverDetail.js';

	let {
		provider,
		providerId,
		seasons,
		canWant,
		onWantEpisode,
		onWantSeason
	}: {
		provider: string;
		providerId: string;
		seasons: DiscoverSeason[];
		canWant: boolean;
		onWantEpisode: (season: number, episode: number) => Promise<void>;
		onWantSeason: (s: DiscoverSeason) => Promise<void>;
	} = $props();

	const ordered = $derived(listedSeasons(seasons));
	const episodes = new SvelteMap<number, DiscoverEpisode[]>();
	const failed = new SvelteSet<number>();
	const open = new SvelteSet<number>();
	let busy = $state<string | null>(null);

	async function toggle(n: number) {
		if (open.has(n)) return void open.delete(n);
		open.add(n);
		if (episodes.has(n)) return;
		failed.delete(n);
		try {
			episodes.set(n, (await getDiscoverSeason(provider, providerId, n)).episodes);
		} catch {
			failed.add(n);
		}
	}

	async function run(key: string, fn: () => Promise<void>) {
		busy = key;
		try {
			await fn();
		} finally {
			busy = null;
		}
	}
</script>

<section class="seasons">
	<h2>Seasons</h2>
	{#if !ordered.length}
		<p class="muted">No seasons listed yet.</p>
	{/if}
	{#each ordered as s (s.season_number)}
		{@const n = s.season_number}
		<div class="season">
			<div class="head">
				<button class="toggle" aria-expanded={open.has(n)} onclick={() => toggle(n)}>
					<ChevronDown size={18} class={open.has(n) ? 'flip' : ''} />
					<strong>{seasonLabel(s)}</strong>
					<span class="muted">
						{joinMeta(
							s.episode_count ? `${s.episode_count} episodes` : null,
							s.air_date?.slice(0, 4)
						)}
					</span>
				</button>
				{#if canWant}
					<button
						class="btn btn-quiet btn-sm"
						disabled={busy !== null}
						onclick={() => run(`s${n}`, () => onWantSeason(s))}
					>
						{busy === `s${n}` ? 'Wanting…' : 'Want season'}
					</button>
				{/if}
			</div>
			{#if open.has(n)}
				{#if failed.has(n)}
					<p class="err">
						Couldn't load this season. <button
							class="link"
							onclick={() => {
								open.delete(n);
								void toggle(n);
							}}
						>
							Try again
						</button>
					</p>
				{:else if !episodes.has(n)}
					<p class="muted pad">Loading episodes…</p>
				{:else if !episodes.get(n)?.length}
					<p class="muted pad">No episodes listed.</p>
				{:else}
					<ol class="eps">
						{#each episodes.get(n) ?? [] as ep (ep.episode_number)}
							<li>
								<span class="num">{ep.episode_number}</span>
								<div class="ep">
									<strong>{ep.title ?? `Episode ${ep.episode_number}`}</strong>
									<span class="muted">{joinMeta(ep.air_date, formatRuntime(ep.runtime))}</span>
									{#if ep.description}<p>{ep.description}</p>{/if}
								</div>
								{#if canWant}
									<button
										class="btn btn-quiet btn-sm"
										disabled={busy !== null}
										onclick={() =>
											run(`e${n}:${ep.episode_number}`, () => onWantEpisode(n, ep.episode_number))}
									>
										{busy === `e${n}:${ep.episode_number}` ? 'Wanting…' : 'Want'}
									</button>
								{/if}
							</li>
						{/each}
					</ol>
				{/if}
			{/if}
		</div>
	{/each}
</section>

<style>
	.seasons {
		max-width: 960px;
	}
	h2 {
		font-size: var(--fs-xl);
		margin-bottom: 12px;
	}
	.season {
		border-radius: var(--r3);
		background: var(--elev1);
		margin-bottom: 8px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-right: 12px;
	}
	.toggle {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 56px;
		padding: 0 14px;
		text-align: left;
	}
	.toggle :global(.flip) {
		transform: rotate(180deg);
	}
	.eps {
		list-style: none;
		margin: 0;
		padding: 0 12px 12px;
	}
	.eps li {
		display: grid;
		grid-template-columns: 32px 1fr auto;
		gap: 12px;
		align-items: start;
		padding: 10px 4px;
		border-top: 1px solid var(--line-soft);
	}
	.num {
		color: var(--text-lo);
		font-weight: 650;
		padding-top: 2px;
	}
	.ep {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.ep p {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.pad,
	.err {
		padding: 0 14px 14px;
	}
	.err {
		color: var(--err);
	}
	.link {
		text-decoration: underline;
	}
</style>
