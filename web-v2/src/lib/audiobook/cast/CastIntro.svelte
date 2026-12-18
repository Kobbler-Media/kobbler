<script lang="ts">
	import MicVocal from '@lucide/svelte/icons/mic-vocal';

	let { starting, onStart }: { starting: boolean; onStart: () => void } = $props();
</script>

<section class="intro">
	<span class="hero" aria-hidden="true"><MicVocal size={44} /></span>
	<h2>Turn this book into a full-cast audiobook</h2>
	<p class="muted">
		Every character gets a voice of their own, with a narrator for everything else.
	</p>
	<ol class="how">
		<li><strong>Analysis.</strong> Kobbler reads the book and works out who says each line.</li>
		<li><strong>Speakers.</strong> Sort out any lines it couldn't place.</li>
		<li><strong>Voices.</strong> Listen to each character and pick a take.</li>
		<li><strong>Render.</strong> The audiobook lands in your library.</li>
	</ol>
	<button type="button" class="btn btn-primary" disabled={starting} onclick={onStart}>
		{starting ? 'Starting…' : 'Start the analysis'}
	</button>
	<p class="muted small">Analysis runs in the background and can take a while for a long book.</p>
</section>

<style>
	.intro {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		padding: 40px 20px;
		text-align: center;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
	}
	.hero {
		color: var(--action);
	}
	h2 {
		font-size: var(--fs-xl);
	}
	.how {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 4px 0;
		padding-left: 20px;
		text-align: left;
		max-width: 520px;
		color: var(--text-md);
	}
	.how strong {
		color: var(--text-hi);
	}
	.small {
		font-size: var(--fs-xs);
	}
</style>
