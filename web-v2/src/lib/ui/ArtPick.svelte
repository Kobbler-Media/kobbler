<script lang="ts">
	import Art from '#lib/ui/Art.svelte';

	let {
		label,
		ratio,
		fit = 'cover',
		file = $bindable(null)
	}: { label: string; ratio: string; fit?: 'cover' | 'contain'; file?: File | null } = $props();

	let src = $state<string | null>(null);
	$effect(() => {
		if (!file) {
			src = null;
			return;
		}
		const url = URL.createObjectURL(file);
		src = url;
		return () => URL.revokeObjectURL(url);
	});

	function pick(e: Event & { currentTarget: HTMLInputElement }) {
		file = e.currentTarget.files?.[0] ?? null;
		e.currentTarget.value = '';
	}
</script>

<div class="pick">
	<div class="frame"><Art {src} {ratio} {fit} seed={label} /></div>
	<label class="btn btn-quiet btn-sm">
		{file ? `Change ${label.toLowerCase()}` : `Add a ${label.toLowerCase()}`}
		<input
			type="file"
			accept="image/*"
			class="sr-only"
			onchange={pick}
			aria-label="Choose a {label.toLowerCase()}"
		/>
	</label>
</div>

<style>
	.pick {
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
</style>
