<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Cast from '@lucide/svelte/icons/cast';
	import PictureInPicture from '@lucide/svelte/icons/picture-in-picture-2';

	interface Props {
		title: string;
		subtitle: string | null;
		backHref: string;
		backLabel: string;
		onBack: (e: MouseEvent) => void;
		cast: { connected: boolean; device: string | null } | null;
		onCast: () => void;
		pip: boolean;
		onPip: (() => void) | null;
	}

	let { title, subtitle, backHref, backLabel, onBack, cast, onCast, pip, onPip }: Props = $props();
</script>

<header class="top">
	<a class="icon-btn" href={backHref} aria-label={backLabel} title={backLabel} onclick={onBack}>
		<ChevronLeft size={24} />
	</a>
	<div class="titles">
		<h1>{title}</h1>
		{#if subtitle}<p>{subtitle}</p>{/if}
	</div>
	{#if cast}
		<button
			class="icon-btn"
			class:on={cast.connected}
			aria-label={cast.connected ? `Casting to ${cast.device ?? 'a device'}` : 'Cast to a device'}
			title={cast.connected ? `Casting to ${cast.device ?? 'a device'}` : 'Cast to a device'}
			onclick={onCast}
		>
			<Cast size={22} />
		</button>
	{/if}
	{#if onPip}
		<button
			class="icon-btn"
			class:on={pip}
			aria-label="Picture in picture"
			aria-pressed={pip}
			title="Picture in picture"
			onclick={onPip}
		>
			<PictureInPicture size={22} />
		</button>
	{/if}
</header>

<style>
	.top {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: max(16px, env(safe-area-inset-top)) 20px 16px;
	}
	.titles {
		flex: 1;
		min-width: 0;
		padding-left: 4px;
	}
	h1 {
		font-size: var(--fs-lg);
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	p {
		color: var(--text-md);
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.on {
		color: var(--action);
	}
</style>
