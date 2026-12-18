import type { LivetvRecording } from '#lib/api/types.js';
import type { IptvRecordingInfo } from '#lib/api/iptv.js';
import type { Source } from './guide.js';

export type RecStatus = 'scheduled' | 'recording' | 'completed' | 'failed' | 'cancelled';

export interface RecRow {
	key: string;
	id: string;
	source: Source;
	title: string;
	subtitle: string | null;
	channel: string;
	start: number;
	end: number;
	status: RecStatus;
	image: string | null;
	sizeBytes: number | null;
	durationS: number | null;
	error: string | null;
	adBreaks: number | null;
	/** In-progress tuner captures can be watched from the start once enough is on disk. */
	playable: boolean;
	ruleId: string | null;
}

const KNOWN: RecStatus[] = ['scheduled', 'recording', 'completed', 'failed', 'cancelled'];
const statusOf = (s: string): RecStatus =>
	KNOWN.includes(s as RecStatus) ? (s as RecStatus) : 'failed';

export function fromTunerRecording(r: LivetvRecording): RecRow {
	const status = r.is_in_progress ? 'recording' : statusOf(r.status);
	return {
		key: `tuner:${r.id}`,
		id: r.id,
		source: 'tuner',
		title: r.title,
		subtitle: [r.episode_number, r.episode_title].filter(Boolean).join(' · ') || null,
		channel: r.channel_name,
		start: Date.parse(r.actual_start ?? r.scheduled_start),
		end: Date.parse(r.scheduled_end),
		status,
		image: r.image_url,
		sizeBytes: r.size_bytes,
		durationS: r.duration_seconds,
		error: r.error,
		adBreaks: r.ad_breaks?.length ?? 0,
		playable: status === 'completed' || (status === 'recording' && r.playable_from_start),
		ruleId: r.series_rule_id
	};
}

export function fromIptvRecording(
	r: IptvRecordingInfo,
	channelName: (id: string) => string
): RecRow {
	const status = statusOf(r.status);
	return {
		key: `iptv:${r.id}`,
		id: r.id,
		source: 'iptv',
		title: r.title,
		subtitle: null,
		channel: channelName(r.channel_id),
		start: Date.parse(r.start_time),
		end: Date.parse(r.end_time),
		status,
		image: null,
		sizeBytes: r.file_size_bytes,
		durationS: r.duration_seconds,
		error: r.error_message,
		adBreaks: null,
		playable: status === 'completed' && !!r.file_path,
		ruleId: null
	};
}

export interface Split {
	live: RecRow[];
	done: RecRow[];
	scheduled: RecRow[];
}

/** Recording now first, then finished newest first; the queue soonest first. Cancelled rows drop out. */
export function splitRecordings(rows: RecRow[]): Split {
	const by = (dir: 1 | -1) => (a: RecRow, b: RecRow) => dir * (a.start - b.start);
	return {
		live: rows.filter((r) => r.status === 'recording').sort(by(1)),
		done: rows.filter((r) => r.status === 'completed' || r.status === 'failed').sort(by(-1)),
		scheduled: rows.filter((r) => r.status === 'scheduled').sort(by(1))
	};
}

/** "mm:ss" or "h:mm:ss" for a position in a recording. */
export function formatPosition(seconds: number): string {
	const s = Math.max(0, Math.round(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const p = (n: number) => String(n).padStart(2, '0');
	return h ? `${h}:${p(m)}:${p(s % 60)}` : `${p(m)}:${p(s % 60)}`;
}

/** Parses "ss", "mm:ss" or "h:mm:ss"; null for anything else. */
export function parsePosition(text: string): number | null {
	const parts = text.trim().split(':');
	if (!parts.length || parts.length > 3 || parts.some((x) => !/^\d+$/.test(x))) return null;
	return parts.map(Number).reduce((acc, n) => acc * 60 + n, 0);
}

export function breakProblem(
	start: number | null,
	end: number | null,
	length: number | null
): string | null {
	if (start == null || end == null) return 'Use minutes and seconds, like 12:30.';
	if (end <= start) return 'The end has to be after the start.';
	if (length != null && end > length) return 'That runs past the end of the recording.';
	return null;
}
