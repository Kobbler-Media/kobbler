<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import type { LivetvFollowMatch } from '#lib/api/types.js';
	import { follows } from './follows.svelte.js';

	/** Follows a show (its whole title) or a team (the name anywhere in a title). */
	let { title, match }: { title: string; match: LivetvFollowMatch } = $props();
	const on = $derived(follows.has(title));
	let busy = $state(false);

	async function toggle() {
		busy = true;
		await follows.toggle(title, match);
		busy = false;
	}
</script>

<button
	class="star"
	aria-pressed={on}
	aria-label="Follow {title}"
	title={on ? `Following ${title}` : `Follow ${title}`}
	disabled={busy}
	onclick={toggle}
>
	<Star size={18} fill={on ? 'currentColor' : 'none'} />
</button>

<style>
	.star {
		flex: none;
		display: grid;
		place-items: center;
		width: 40px;
		height: 36px;
		color: var(--star-off, var(--text-lo));
	}
	.star:hover {
		color: var(--star-on, var(--acc-home));
	}
	.star[aria-pressed='true'] {
		color: var(--star-on, var(--acc-home));
	}
</style>
