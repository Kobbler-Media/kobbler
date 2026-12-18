<script lang="ts">
	import type { MigrationImportResult } from '#lib/api/settings.js';
	import { link } from '#lib/shell/link.js';
	import { resultLines } from './migration.js';

	let {
		result,
		wantMissing,
		shows,
		onclose
	}: { result: MigrationImportResult; wantMissing: boolean; shows: boolean; onclose: () => void } =
		$props();
</script>

<div class="result" role="status">
	<h3>Import finished</h3>
	<ul class="lines">
		{#each resultLines(result, { wantMissing, shows }) as line (line)}<li>{line}</li>{/each}
	</ul>
	{#if result.skipped_reasons.length}
		<ul class="skipped">
			{#each result.skipped_reasons as s, i (i)}
				<li><span class="t">{s.title}</span><span class="muted">{s.reason}</span></li>
			{/each}
		</ul>
	{/if}
	<div class="actions">
		<a class="btn btn-quiet btn-sm" href={link('/tv')}>Go to TV shows</a>
		<a class="btn btn-quiet btn-sm" href={link('/movies')}>Go to movies</a>
		<button class="btn btn-quiet btn-sm" onclick={onclose}>Done</button>
	</div>
</div>

<style>
	.result {
		margin-top: 16px;
		padding: 16px;
		border-radius: var(--r2);
		background: var(--elev2);
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	h3 {
		font-size: var(--fs-md);
	}
	.lines {
		padding-left: 18px;
		color: var(--text-md);
	}
	.skipped {
		list-style: none;
		max-height: 220px;
		overflow-y: auto;
		font-size: var(--fs-sm);
	}
	.skipped li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 6px 0;
		border-top: 1px solid var(--line-soft);
	}
	.t {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
</style>
