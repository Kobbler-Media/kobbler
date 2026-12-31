<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { joinMeta } from '#lib/media/format.js';
	import { backClick } from '#lib/shell/trail.js';
	import Art from '#lib/ui/Art.svelte';
	import { lifeDates } from './filmography.js';

	let {
		person: p,
		image,
		owned,
		credits,
		back,
		actions
	}: {
		person: {
			name: string;
			bio?: string | null;
			birth_date?: string | null;
			death_date?: string | null;
			place_of_birth?: string | null;
			known_for_department?: string | null;
		};
		image: string | null;
		/** How many of their credits are in the library. */
		owned: number;
		credits: number;
		back: { label: string; href: string };
		actions?: Snippet;
	} = $props();

	let bioOpen = $state(false);
	const facts = $derived(
		joinMeta(p.known_for_department, lifeDates(p.birth_date, p.death_date), p.place_of_birth)
	);
</script>

<a class="back" href={back.href} onclick={backClick}><ChevronLeft size={18} /> {back.label}</a>
<header class="hero">
	<div class="portrait">
		<Art src={image} alt="" ratio="2 / 3" seed={p.name} position="50% 20%" eager />
	</div>
	<div class="info">
		<h1>{p.name}</h1>
		{#if facts}<p class="facts">{facts}</p>{/if}
		<p class="muted">
			{joinMeta(owned ? `${owned} in your library` : null, credits ? `${credits} credits` : null)}
		</p>
		{#if p.bio}
			<p class={['bio', { open: bioOpen }]}>{p.bio}</p>
			{#if p.bio.length > 360}<button class="more-link" onclick={() => (bioOpen = !bioOpen)}>
					{bioOpen ? 'Less' : 'More'}
				</button>{/if}
		{/if}
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</div>
</header>

<style>
	.hero {
		display: flex;
		gap: clamp(20px, 3vw, 40px);
		padding: 16px var(--gutter) 28px;
		align-items: flex-end;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 34px;
		margin: 4px var(--gutter) 0;
		padding: 0 14px 0 10px;
		border-radius: var(--pill);
		background: var(--elev1);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.portrait {
		flex: none;
		width: clamp(140px, 16vw, 260px);
		border-radius: var(--r3);
		overflow: hidden;
		box-shadow: var(--shadow-lift);
	}
	.info {
		display: flex;
		flex-direction: column;
		gap: 10px;
		max-width: 760px;
	}
	h1 {
		font-size: clamp(32px, 3.4vw, 56px);
		font-weight: 700;
	}
	.facts {
		color: var(--text-md);
	}
	.bio {
		color: var(--text-md);
		line-height: 1.6;
		display: -webkit-box;
		-webkit-line-clamp: 5;
		line-clamp: 5;
		-webkit-box-orient: vertical;
		overflow: hidden;
		white-space: pre-line;
	}
	.bio.open {
		display: block;
	}
	.more-link {
		align-self: flex-start;
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	.actions {
		display: flex;
		gap: 12px;
		align-items: center;
		flex-wrap: wrap;
		margin-top: 6px;
	}
	@media (max-width: 700px) {
		/* The top bar's arrow is the way back on phones. */
		.back {
			display: none;
		}
		.hero {
			flex-direction: column;
			align-items: center;
			text-align: center;
		}
		.info {
			align-items: center;
		}
		.actions {
			justify-content: center;
		}
	}
</style>
