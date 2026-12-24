<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import ButtonRow from './ButtonRow.svelte';
	import { useLayout } from './layout.svelte.js';
	import Top, { type Back } from './Top.svelte';

	/** Title, bar and buttons: one block at the bottom, except that a phone puts the title beside Back. */
	interface Props extends ComponentProps<typeof ButtonRow> {
		title: string;
		/** Above the title: the channel, what is recording. */
		who?: Snippet;
		about: string;
		/** To the right of it: what is next, when it ends. */
		after: string;
		/** The one line a phone has room for. */
		brief: Snippet;
		back: Back;
		/** Top right: cast, picture in picture. */
		tools?: Snippet;
		/** Beside the title: what can be skipped. */
		offer?: Snippet;
		/** Takes the title's place: the chapters. */
		over?: Snippet;
		notice?: string | null;
		bar: Snippet;
		/** On a phone, at the edges of the picture. */
		sides?: Snippet;
		hidden: boolean;
		onhold: (reason: string, on: boolean) => void;
	}

	let {
		title,
		who,
		about,
		after,
		brief,
		back,
		tools,
		offer,
		over,
		notice = null,
		bar,
		sides,
		hidden,
		onhold,
		...row
	}: Props = $props();

	const layout = useLayout();
	/** A phone's menu stands alone over the picture, with the row of buttons still there. */
	const alone = $derived(layout.phone && row.open !== null && !over);
</script>

{#snippet heading()}
	<div class="heading">
		<h1>{title}</h1>
		<p>{@render brief()}</p>
	</div>
{/snippet}

<div class={['controls', { hidden, phone: layout.phone, upright: layout.upright }]} inert={hidden}>
	<Top {back} heading={layout.phone ? heading : undefined} tools={alone ? undefined : tools} />

	{#if layout.phone && !alone && !over}{@render sides?.()}{/if}

	<div
		class="block"
		role="group"
		aria-label="Playback controls"
		onfocusin={(e) => onhold('focus', (e.target as Element).matches(':focus-visible'))}
		onfocusout={() => onhold('focus', false)}
		onpointerenter={(e) => e.pointerType === 'mouse' && onhold('hover', true)}
		onpointerleave={() => onhold('hover', false)}
	>
		{#if over}
			{@render over()}
		{:else if layout.phone}
			{#if offer && !alone}<div class="offer">{@render offer()}</div>{/if}
		{:else}
			<div class="head">
				<div class="names">
					{#if who}<div class="who">{@render who()}</div>{/if}
					<h1>{title}</h1>
				</div>
				{#if offer}<div class="offer">{@render offer()}</div>{/if}
			</div>
			<div class="about"><span>{about}</span><span>{after}</span></div>
		{/if}
		{#if notice}<p class="notice" role="status">{notice}</p>{/if}
		{@render bar()}
		<ButtonRow {...row} />
	</div>
</div>

<style>
	.controls {
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;
		transition: opacity 0.2s;
	}
	.controls > * {
		pointer-events: auto;
	}
	.hidden {
		opacity: 0;
	}
	.hidden > * {
		pointer-events: none;
	}
	.block {
		position: absolute;
		inset: auto 0 0;
		padding: 0 var(--right) max(20px, env(safe-area-inset-bottom)) var(--left);
	}
	.head {
		display: flex;
		align-items: flex-end;
		gap: 24px;
	}
	.names {
		flex: 1;
		min-width: 0;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 26px;
		color: var(--text-md);
		font-weight: 500;
	}
	.names h1 {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		max-width: 22em;
		margin: 4px 0 2px;
		padding-bottom: 2px;
		font: 700 clamp(26px, 3vw, 42px) / 1.08 var(--font-display);
		text-wrap: balance;
	}
	.offer {
		flex: none;
		padding-bottom: 4px;
	}
	.about {
		display: flex;
		justify-content: space-between;
		gap: 24px;
		min-height: 1.5em;
		color: var(--text-md);
		font-weight: 500;
	}
	.about span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.about span + span {
		flex: none;
		max-width: 48%;
	}
	.notice {
		max-width: 760px;
		margin: 6px 0 0;
		padding: 8px 14px;
		border-radius: 12px;
		background: var(--elev2);
		font-weight: 500;
	}
	.heading {
		flex: 1;
		min-width: 0;
		padding-top: 2px;
		pointer-events: none;
	}
	.heading h1,
	.heading p {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.heading h1 {
		font: 650 18px/1.25 var(--font-display);
	}
	.heading p {
		margin-top: 2px;
		color: var(--text-md);
		font-size: 13.5px;
		font-weight: 500;
		line-height: 18px;
	}
	.phone .block {
		padding-bottom: max(8px, env(safe-area-inset-bottom));
	}
	.phone .offer {
		display: flex;
		justify-content: flex-end;
		padding: 0 0 2px;
	}
	.phone .notice {
		margin: 0 0 2px;
		padding: 6px 12px;
		font-size: 13.5px;
	}
	.upright .block {
		padding-bottom: max(20px, env(safe-area-inset-bottom));
	}
	@media (prefers-reduced-motion: reduce) {
		.controls {
			transition: none;
		}
	}
</style>
