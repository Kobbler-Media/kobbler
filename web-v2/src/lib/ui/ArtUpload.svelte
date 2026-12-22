<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Art from '#lib/ui/Art.svelte';
	import { toasts } from '@koblibs/ui';

	let {
		label,
		current,
		ratio,
		fit = 'cover',
		upload
	}: {
		label: string;
		current?: string | null;
		ratio: string;
		fit?: 'cover' | 'contain';
		upload: (f: File) => Promise<void>;
	} = $props();

	let busy = $state(false);
	// Same URL after an upload; a query suffix makes the browser fetch the new image.
	let bust = $state(0);
	const src = $derived(
		current ? (bust ? `${current}${current.includes('?') ? '&' : '?'}v=${bust}` : current) : null
	);

	async function pick(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		busy = true;
		try {
			await upload(file);
			bust = Date.now();
			toasts.show(`${label} updated`);
			await invalidateAll();
		} catch (err) {
			toasts.error(`Could not upload the ${label.toLowerCase()}`, err);
		} finally {
			busy = false;
		}
	}
</script>

<div class="up">
	<div class="frame"><Art {src} {ratio} {fit} seed={label} /></div>
	<label class={['btn btn-quiet btn-sm', { busy }]}>
		{busy
			? 'Uploading…'
			: current
				? `Change ${label.toLowerCase()}`
				: `Add a ${label.toLowerCase()}`}
		<input
			type="file"
			accept="image/*"
			class="sr-only"
			disabled={busy}
			onchange={pick}
			aria-label="Replace {label.toLowerCase()}"
		/>
	</label>
</div>

<style>
	.up {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
	.frame {
		border-radius: var(--r2);
		overflow: hidden;
		background: var(--elev2);
	}
	label {
		justify-content: center;
		cursor: pointer;
	}
	label:focus-within {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
	.busy {
		opacity: 0.6;
		pointer-events: none;
	}
</style>
