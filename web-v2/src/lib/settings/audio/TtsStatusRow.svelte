<script lang="ts">
	import type { TtsStatus } from '#lib/api/voices.js';
	import { advanced, SettingRow } from '@koblibs/ui';
	import { ttsStatusLine } from './tts.js';

	let { status, enabled }: { status: TtsStatus | null; enabled: boolean } = $props();
	const line = $derived(ttsStatusLine(status, enabled));
</script>

<SettingRow
	label="Speech service"
	help={advanced.on && status?.service_url ? status.service_url : ''}
>
	<span class="status {line.tone}" role="status">
		<span class="dot" aria-hidden="true"></span>{line.text}
	</span>
</SettingRow>

<style>
	.status {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: var(--fs-sm);
		color: var(--text-md);
		text-align: right;
	}
	.dot {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--text-xlo);
	}
	.ok .dot {
		background: var(--ok);
	}
	.warn .dot {
		background: var(--warn);
	}
	.warn {
		color: var(--text-hi);
	}
</style>
