<script lang="ts">
	import { copyLine, type CopySource } from './copy.js';
	import { joinMeta } from './format.js';

	let {
		file
	}: { file: CopySource & { file_path: string; format?: string | null; available?: boolean } } =
		$props();
</script>

<div class="copy">
	<span class="label">Copy:</span>
	<bdi>{copyLine(file)}</bdi>
</div>
<div class="path" title={file.file_path}><bdi>{file.file_path}</bdi></div>
{#if file.format || file.available === false}
	<div class="meta">
		{joinMeta(file.format?.toUpperCase(), file.available === false ? 'missing on disk' : null)}
	</div>
{/if}

<style>
	.copy {
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.label,
	.meta {
		color: var(--muted);
	}
	.meta {
		font-size: var(--fs-sm);
	}
	.path {
		color: var(--muted);
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		direction: rtl;
		text-align: left;
	}
</style>
