import { route } from '#lib/shell/link.js';
import type { Source } from './guide.js';

// The player tells tuner channels from IPTV ones by `source=iptv` (see
// parsePlayRequest); `stream` picks one IPTV source and `catchup` an aired
// EPG entry to replay from the archive.
export function watchChannelHref(
	source: Source,
	id: string,
	opts: { stream?: string; catchup?: string } = {}
): string {
	return route(
		'/play/[kind]/[id]',
		{ kind: 'channel', id },
		source === 'iptv' ? { source: 'iptv', ...opts } : undefined
	);
}

export function playRecordingHref(source: Source, id: string): string {
	return route(
		'/play/[kind]/[id]',
		{ kind: 'recording', id },
		source === 'iptv' ? { source: 'iptv' } : undefined
	);
}
