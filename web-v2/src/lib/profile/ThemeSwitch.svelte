<script lang="ts">
	import Segmented from '#lib/manage/Segmented.svelte';
	import { THEMES, type ThemeChoice } from '#lib/shell/theme.js';
	import { theme } from '#lib/state/theme.svelte.js';
</script>

<div class="theme">
	<h2>Colours</h2>
	<Segmented
		label="Colours"
		options={THEMES}
		value={theme.choice}
		onchange={(id) => theme.set(id as ThemeChoice)}
	/>
</div>

<style>
	.theme {
		margin-top: 16px;
		padding-top: 12px;
		border-top: 1px solid var(--line-soft);
	}
	h2 {
		margin-bottom: 8px;
		font-family: var(--font);
		font-size: var(--fs-sm);
		font-weight: 400;
		color: var(--text-lo);
	}
</style>
