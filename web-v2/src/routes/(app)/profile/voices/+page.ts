import { getTtsStatus } from '#lib/api/audiobooks.js';
import { must } from '#lib/api/load.js';
import { getActivePreset, listVoicePresets } from '#lib/api/voices.js';
import { profileLoad } from '#lib/profile/load.js';

export const load = () =>
	profileLoad('voices', async () => {
		const [presets, active, tts] = await Promise.all([
			must(listVoicePresets()),
			getActivePreset().catch(() => null),
			getTtsStatus().catch(() => null)
		]);
		return { presets, activeId: active?.id ?? null, tts };
	});
