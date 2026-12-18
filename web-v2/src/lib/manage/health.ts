import type { PlaybackReport } from '#lib/api/types.js';
import type { Tone } from '@koblibs/ui';

const TONE: Record<string, Tone> = {
	healthy: 'ok',
	degraded: 'want',
	unreachable: 'bad',
	failing: 'bad',
	idle: 'quiet',
	disabled: 'quiet'
};

export function healthPill(status: string): { label: string; tone: Tone } {
	return { label: status.charAt(0).toUpperCase() + status.slice(1), tone: TONE[status] ?? 'quiet' };
}

const CLIENTS: Record<string, string> = {
	android: 'Android',
	androidtv: 'Android TV',
	desktop: 'Desktop app',
	ios: 'iOS',
	web: 'Browser'
};

export const clientLabel = (kind: string | null | undefined) =>
	kind ? (CLIENTS[kind] ?? kind) : 'Unknown client';

/** Reports open with "Playback failed" and a context block; the line worth
 *  showing collapsed is the first one naming an exception or error. */
export function reportHeadline(detail: string): string {
	const lines = detail.split('\n').map((l) => l.trim());
	return lines.find((l) => /Exception|Error/.test(l)) || lines.find(Boolean) || 'Playback failed';
}

/** Direct .ts versus an HLS playlist is the first thing a playback bug turns on. */
export function streamPath(url: string | null): string | null {
	if (!url) return null;
	if (url.includes('/stream.ts')) return 'Direct';
	if (url.includes('.m3u8')) return 'HLS';
	return null;
}

export function reportsJson(reports: PlaybackReport[]): string {
	return JSON.stringify(reports, null, 2);
}

export function reportsFilename(reports: PlaybackReport[], now = new Date()): string {
	const day = now.toISOString().slice(0, 10);
	return reports.length === 1
		? `playback-report-${reports[0].id}.json`
		: `playback-reports-${day}.json`;
}

export function statusTone(code: number | null): Tone {
	if (code == null) return 'quiet';
	if (code >= 500) return 'bad';
	if (code >= 400) return 'want';
	return 'ok';
}
