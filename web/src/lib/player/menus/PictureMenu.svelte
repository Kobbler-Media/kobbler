<script lang="ts">
	import type { AspectMode } from '../pictureCrop.js';
	import { prefs } from '../prefs.svelte.js';
	import { useLayout } from '../ui/layout.svelte.js';
	import Menu from '../ui/Menu.svelte';
	import Segments from '../ui/Segments.svelte';
	import Switch from '../ui/Switch.svelte';

	let {
		live,
		canTrim
	}: {
		live: boolean;
		/** The black bars in this video have been measured. */
		canTrim: boolean;
	} = $props();

	const layout = useLayout();
	const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => ({ value, label: `${value}x` }));
	const SHAPES: { value: AspectMode; label: string }[] = [
		{ value: 'auto', label: 'Auto' },
		{ value: 'fit', label: 'Fit' },
		{ value: 'fill', label: 'Fill' },
		{ value: 'stretch', label: 'Stretch' }
	];
	// Two by two, with the ones people switch between on the lower line.
	const SQUARE = [SHAPES[0], SHAPES[3], SHAPES[1], SHAPES[2]];
	const small = $derived(live && layout.phone);
</script>

{#snippet speed()}
	{#if !live}
		<div>
			<h3>Speed</h3>
			<Segments label="Speed" options={RATES} value={prefs.rate} onpick={(r) => prefs.setRate(r)} />
		</div>
	{/if}
{/snippet}

<Menu
	id="picture"
	label={live ? 'Picture' : 'Speed and picture'}
	width={400}
	phoneWidth={live ? 224 : 324}
>
	<div class={['parts', { phone: layout.phone }]}>
		{#if !layout.phone}{@render speed()}{/if}
		<div>
			<h3>Shape</h3>
			<Segments
				label="Shape"
				options={small ? SQUARE : SHAPES}
				value={prefs.aspect}
				square={small}
				onpick={(a) => prefs.setAspect(a)}
			/>
		</div>
		{#if canTrim}
			<div class="trim">
				<Switch
					label="Trim black bars on all videos"
					detail={layout.phone
						? ''
						: 'Stays on for this device. Each video is measured on its own.'}
					on={prefs.trimBars}
					onclick={() => prefs.setTrimBars(!prefs.trimBars)}
				/>
			</div>
		{/if}
		{#if layout.phone}{@render speed()}{/if}
	</div>
</Menu>

<style>
	.parts {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.phone {
		overflow-y: auto;
		scrollbar-width: none;
	}
	.phone > div {
		flex: none;
	}
	.phone .trim {
		order: -1;
	}
</style>
