<script lang="ts">
	import { SettingRow } from '@koblibs/ui';
	import type { StatusLine } from './status.js';

	let { label, line }: { label: string; line: StatusLine } = $props();
</script>

<SettingRow {label} help={line.text} error={line.detail ?? ''}>
	<span class="pill {line.tone}" role="status"><span class="dot"></span>{line.badge}</span>
</SettingRow>

<style>
	.ok {
		color: var(--ok);
	}
	.warn {
		color: var(--warn);
	}
	.err {
		color: var(--err);
	}
	.muted {
		color: var(--text-lo);
	}
</style>
