<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A page one level into settings or the profile: name and one line of help, then one card. */
	let {
		title,
		help = '',
		section,
		actions,
		footer,
		plain = false,
		children
	}: {
		title: string;
		help?: string;
		/** Browser tab suffix. */
		section: string;
		actions?: Snippet;
		footer?: Snippet;
		/** The content brings its own cards. */
		plain?: boolean;
		children: Snippet;
	} = $props();
</script>

<svelte:head><title>{title} · {section} · kobbler</title></svelte:head>

<header>
	<div>
		<h1>{title}</h1>
		{#if help}<p class="muted">{help}</p>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>
<div class={{ card: !plain }}>
	{@render children()}
	{#if footer}<footer>{@render footer()}</footer>{/if}
</div>

<style>
	header {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 24px;
		margin-bottom: 16px;
	}
	header > div:first-child {
		min-width: 0;
	}
	h1 {
		font-size: var(--fs-2xl);
	}
	.actions {
		flex: none;
		display: flex;
		gap: 8px;
	}
	.card {
		padding: 8px clamp(16px, 2vw, 24px);
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	footer {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-top: 4px;
		padding: 12px 0;
		border-top: 1px solid var(--line-soft);
	}
	@media (max-width: 699px) {
		header {
			align-items: center;
			margin-bottom: 12px;
		}
		.muted {
			font-size: var(--fs-sm);
		}
		/* The phone top bar already names the page. */
		h1 {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
</style>
