import { toasts } from '@koblibs/ui';
import * as api from '#lib/api/index.js';
import type { GuideChannel, GuideProgramme } from './guide.js';

/** Sets one programme to record, or calls that off. False when the server refused. */
export async function toggleRecording(p: GuideProgramme, c: GuideChannel): Promise<boolean> {
	try {
		if (p.recording) {
			await api.deleteLivetvRecording(p.recording.id);
			toasts.show(`Cancelled the recording of ${p.title}`);
		} else {
			if (c.source === 'tuner') await api.createLivetvRecording({ guide_id: p.id });
			else await api.recordFromEpg({ epg_id: p.id });
			toasts.show(`Recording ${p.title}`);
		}
		return true;
	} catch (e) {
		toasts.error(
			p.recording ? 'Could not cancel that recording' : 'Could not schedule that recording',
			e
		);
		return false;
	}
}
