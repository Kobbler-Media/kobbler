<script lang="ts">
	import VoicePresets from '#lib/settings/audio/voices/VoicePresets.svelte';

	let { data } = $props();
</script>

<VoicePresets presets={data.presets} activeId={data.activeId} status={data.tts} />
