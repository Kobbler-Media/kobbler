import {
	getAdminDevices,
	getMyNotificationPrefs,
	getSessions,
	getSyncProviders
} from '#lib/api/index.js';
import { getTtsStatus } from '#lib/api/audiobooks.js';
import { getChatMemory, listChatMemoryUsers } from '#lib/api/chat.js';
import { getActivePreset, listVoicePresets } from '#lib/api/voices.js';
import { gate } from '#lib/manage/gate.js';
import { settle } from '#lib/manage/settle.js';
import { auth } from '#lib/state/auth.svelte.js';

export async function load() {
	await gate('member');
	const [prefs, sessions, trackers, devices, presets, active, tts, memory, people] =
		await Promise.all([
			settle(getMyNotificationPrefs()),
			settle(getSessions()),
			settle(getSyncProviders()),
			settle(getAdminDevices()),
			settle(listVoicePresets()),
			getActivePreset().catch(() => null),
			getTtsStatus().catch(() => null),
			settle(getChatMemory()),
			auth.isAdmin ? listChatMemoryUsers().catch(() => []) : Promise.resolve([])
		]);
	return {
		prefs,
		sessions,
		trackers,
		devices,
		presets,
		activeId: active?.id ?? null,
		tts,
		memory,
		people
	};
}
