<script lang="ts">
	import ChannelLogo from './ChannelLogo.svelte';

	let {
		href,
		name,
		logo,
		title,
		meta,
		progress = null,
		tag
	}: {
		href: string;
		name: string;
		logo: string | null;
		title?: string | null;
		meta?: string | null;
		progress?: number | null;
		tag?: string;
	} = $props();
</script>

<a class="card" {href} aria-label={[title, name, meta].filter(Boolean).join(', ')}>
	<span class="plate"><ChannelLogo {name} {logo} size={46} /></span>
	{#if tag}<span class="tag">{tag}</span>{/if}
	<span class="scrim">
		<span class="t">{title || name}</span>
		<span class="m">{meta ?? (title ? name : '')}</span>
	</span>
	{#if progress != null}<span class="bar">
			<span style:width="{Math.max(2, progress)}%"></span>
		</span>{/if}
</a>

<style>
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		width: var(--wide-w, clamp(220px, 16vw, 320px));
		flex: none;
		aspect-ratio: 16 / 10;
		border-radius: 12px;
		overflow: hidden;
		background: linear-gradient(160deg, var(--elev2), var(--elev1));
		border: 1px solid var(--line-soft);
		scroll-snap-align: start;
		transition:
			transform 0.2s var(--ease),
			border-color 0.2s;
	}
	.card:hover,
	.card:focus-visible {
		transform: translateY(-2px);
		border-color: var(--line);
	}
	.plate {
		flex: 1;
		display: grid;
		place-items: center;
		padding-bottom: 28px;
	}
	.plate :global(.logo) {
		background: transparent;
	}
	.tag {
		position: absolute;
		top: 10px;
		left: 10px;
		padding: 2px 10px;
		border-radius: var(--pill);
		background: var(--acc-live);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
	.scrim {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		flex-direction: column;
		padding: 10px 12px 12px;
		background: linear-gradient(transparent, color-mix(in srgb, var(--bg) 85%, transparent) 40%);
	}
	.t,
	.m {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.t {
		font-weight: 650;
	}
	.m {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 4px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--acc-live);
	}
</style>
