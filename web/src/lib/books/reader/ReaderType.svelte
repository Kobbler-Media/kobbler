<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { roving } from '../roving.js';
	import type { ReaderFamily, ReaderSettings, ReaderTheme, ReaderWidth } from './settings.js';

	let {
		settings,
		tracking,
		onChange,
		onTracking
	}: {
		settings: ReaderSettings;
		tracking: boolean;
		onChange: (patch: Partial<ReaderSettings>) => void;
		onTracking: (on: boolean) => void;
	} = $props();

	const THEMES: { id: ReaderTheme; label: string }[] = [
		{ id: 'light', label: 'Light' },
		{ id: 'sepia', label: 'Sepia' },
		{ id: 'dark', label: 'Dark' }
	];
	const FAMILIES: { id: ReaderFamily; label: string }[] = [
		{ id: 'publisher', label: 'Original' },
		{ id: 'serif', label: 'Serif' },
		{ id: 'sans', label: 'Sans' }
	];
	const WIDTHS: { id: ReaderWidth; label: string }[] = [
		{ id: 'narrow', label: 'Narrow' },
		{ id: 'normal', label: 'Normal' },
		{ id: 'wide', label: 'Wide' }
	];
</script>

{#snippet seg<T extends string>(
	label: string,
	list: { id: T; label: string }[],
	value: T,
	set: (v: T) => void
)}
	<div class="row">
		<span class="lbl" id="lbl-{label}">{label}</span>
		<div
			class="seg"
			role="radiogroup"
			aria-labelledby="lbl-{label}"
			{@attach roving({ selector: 'button', orientation: 'horizontal' })}
		>
			{#each list as o (o.id)}
				<button
					role="radio"
					aria-checked={value === o.id}
					aria-current={value === o.id ? 'true' : undefined}
					onclick={() => set(o.id)}
				>
					{o.label}
				</button>
			{/each}
		</div>
	</div>
{/snippet}

<div class="pop" role="group" aria-label="Reading settings">
	{@render seg('Theme', THEMES, settings.theme, (theme) => onChange({ theme }))}
	{@render seg('Font', FAMILIES, settings.family, (family) => onChange({ family }))}
	<div class="row">
		<span class="lbl">Size</span>
		<div class="step">
			<button
				class="icon-btn"
				aria-label="Smaller text"
				disabled={settings.size <= 60}
				onclick={() => onChange({ size: settings.size - 10 })}
			>
				<Minus size={18} />
			</button>
			<span class="val" aria-live="polite">{settings.size}%</span>
			<button
				class="icon-btn"
				aria-label="Larger text"
				disabled={settings.size >= 200}
				onclick={() => onChange({ size: settings.size + 10 })}
			>
				<Plus size={18} />
			</button>
		</div>
	</div>
	<div class="row">
		<span class="lbl">Line spacing</span>
		<div class="step">
			<button
				class="icon-btn"
				aria-label="Tighter lines"
				disabled={settings.leading <= 1.2}
				onclick={() => onChange({ leading: +(settings.leading - 0.1).toFixed(1) })}
			>
				<Minus size={18} />
			</button>
			<span class="val" aria-live="polite">{settings.leading.toFixed(1)}</span>
			<button
				class="icon-btn"
				aria-label="Looser lines"
				disabled={settings.leading >= 2.2}
				onclick={() => onChange({ leading: +(settings.leading + 0.1).toFixed(1) })}
			>
				<Plus size={18} />
			</button>
		</div>
	</div>
	{@render seg('Width', WIDTHS, settings.width, (width) => onChange({ width }))}
	<label class="row toggle">
		<span>
			<span class="lbl">Sync my place</span>
			<span class="hint">Saves where you are so other devices pick up here.</span>
		</span>
		<input
			type="checkbox"
			checked={tracking}
			onchange={(e) => onTracking(e.currentTarget.checked)}
		/>
	</label>
</div>

<style>
	.pop {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 16px;
		width: min(340px, calc(100vw - 24px));
		border-radius: var(--r3);
		background: var(--elev1);
		color: var(--text-hi);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.lbl {
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.hint {
		display: block;
		color: var(--text-lo);
		font-size: var(--fs-xs);
	}
	.seg {
		display: flex;
		background: var(--elev2);
		border-radius: var(--pill);
		padding: 3px;
	}
	.seg button {
		position: relative;
		min-height: 36px;
		padding: 0 12px;
		border-radius: var(--pill);
		font-size: var(--fs-sm);
	}
	.seg button::after {
		content: '';
		position: absolute;
		inset: -4px 0;
	}
	.seg button[aria-checked='true'] {
		background: var(--action);
		color: var(--on-action);
		font-weight: 650;
	}
	.step {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.val {
		min-width: 4ch;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	.toggle input {
		width: 22px;
		height: 22px;
		accent-color: var(--action);
	}
</style>
