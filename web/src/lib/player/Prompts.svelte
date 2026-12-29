<script lang="ts">
	import type { NextEpisodeInfo } from '#lib/api/types.js';
	import { STAY_SECONDS } from './handoff.js';
	import type { HandoffOffer } from './handoffOffer.svelte.js';
	import { episodeSubtitle, type PlayMeta } from './meta.js';
	import Card from './prompt/Card.svelte';
	import Corner from './prompt/Corner.svelte';
	import OfferButton from './prompt/OfferButton.svelte';
	import SkippedNote from './prompt/SkippedNote.svelte';
	import type { PromptState } from './promptState.svelte.js';
	import { RESUME_SECONDS, type ResumeOffer } from './resumeOffer.svelte.js';
	import { formatClock } from './timeline.js';

	/** The one thing being asked, most pressing first. The controls show what can be skipped
	 *  themselves, so only a question outlasts them. */
	let {
		meta,
		next,
		prompt,
		handoff,
		resume,
		controls,
		onjump,
		ontake,
		ondismiss,
		onback
	}: {
		meta: PlayMeta;
		next: NextEpisodeInfo | null;
		prompt: PromptState;
		handoff: HandoffOffer;
		resume: ResumeOffer | null;
		controls: boolean;
		onjump: () => void;
		ontake: () => void;
		ondismiss: () => void;
		onback: (seconds: number) => void;
	} = $props();

	const elsewhere = $derived(handoff.offer);
	const episode = $derived(elsewhere?.episode);
	const code = $derived(
		episode ? episodeSubtitle(episode.season_identifier, episode.episode_identifier, null) : null
	);
	const offer = $derived(prompt.offer);
</script>

{#if elsewhere}
	{const stopped = $derived(`stopped at ${formatClock(elsewhere.position_seconds)}`)}
	<Corner over={controls}>
		<Card
			label="Watched on {elsewhere.client_label ?? 'another device'}"
			title={episode
				? (episode.title ?? `Episode ${episode.episode_identifier}`)
				: (elsewhere.movie_title ?? meta.title)}
			detail={code ? `${code}, ${stopped}` : stopped.replace('s', 'S')}
			art={episode?.still_url ?? meta.art}
			yes={code ? `Go to ${code}` : 'Go there'}
			no="Stay here"
			countdown={handoff.stay.left}
			seconds={STAY_SECONDS}
			counts="no"
			onyes={onjump}
			onno={() => handoff.close()}
		/>
	</Corner>
{:else if resume && resume.at !== null}
	<Corner over={controls}>
		<Card
			label="Pick up where you left off"
			title="Stopped at {formatClock(resume.at)}"
			detail="You started this from the beginning"
			art={meta.art}
			yes="Resume"
			no="Keep watching"
			countdown={resume.count.left}
			seconds={RESUME_SECONDS}
			onyes={() => resume.take()}
			onno={() => resume.close()}
		/>
	</Corner>
{:else if controls}
	<!-- The controls have it beside the title. -->
{:else if prompt.note}
	{const note = $derived(prompt.note)}
	<Corner><SkippedNote text={note.text} onback={() => onback(note.back)} /></Corner>
{:else if offer?.kind === 'next' && next}
	<Corner>
		<Card
			label="Next episode"
			title={next.title ?? `Episode ${next.episode_identifier}`}
			detail={episodeSubtitle(next.season_identifier, next.episode_identifier, null)}
			art={next.still_url}
			yes="Play now"
			no={offer.atEnd ? 'Stay here' : offer.seconds === null ? 'Keep watching' : 'Watch credits'}
			countdown={prompt.countdown}
			seconds={offer.seconds ?? 0}
			onyes={ontake}
			onno={ondismiss}
		/>
	</Corner>
{:else if offer && !prompt.faded}
	<Corner><OfferButton {offer} onclick={ontake} /></Corner>
{/if}
