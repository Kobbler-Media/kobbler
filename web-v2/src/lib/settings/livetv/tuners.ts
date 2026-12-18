import type { LivetvDiscoveredTuner, LivetvTuner } from '#lib/api/types.js';
import { since } from './time.js';

export function tunerName(t: LivetvTuner): string {
	return t.friendly_name || t.model_number || `HDHomeRun ${t.device_id}`;
}

function count(n: number, one: string, many = `${one}s`): string {
	return `${n} ${n === 1 ? one : many}`;
}

export function tunerMeta(t: LivetvTuner, advanced: boolean, now = Date.now()): string[] {
	const parts: string[] = [];
	if (t.model_number && t.model_number !== t.friendly_name) parts.push(t.model_number);
	parts.push(
		t.channel_count
			? `${count(t.channel_count, 'channel')}, ${t.enabled_channel_count} shown`
			: 'No channels yet'
	);
	parts.push(t.last_scan_at ? `Scanned ${since(t.last_scan_at, now)}` : 'Never scanned');
	parts.push(
		t.last_guide_sync_at ? `Guide synced ${since(t.last_guide_sync_at, now)}` : 'Guide never synced'
	);
	parts.push(`${t.leases_in_use} of ${count(t.tuner_count, 'tuner')} in use`);
	if (advanced) {
		parts.push(t.base_url, `Device ${t.device_id}`);
		if (t.firmware_version) parts.push(`Firmware ${t.firmware_version}`);
	}
	return parts;
}

export function candidateName(c: LivetvDiscoveredTuner): string {
	return `HDHomeRun ${c.device_id}`;
}

export function candidateMeta(c: LivetvDiscoveredTuner): string {
	if (c.already_added) return 'Already added';
	return c.local_ip ?? c.base_url;
}

export function discoverySummary(found: LivetvDiscoveredTuner[]): string {
	if (!found.length) return 'No tuners answered on this network. Add one by its address instead.';
	const fresh = found.filter((c) => !c.already_added).length;
	if (!fresh) return `Found ${count(found.length, 'tuner')}, all already added.`;
	return `Found ${count(found.length, 'tuner')}, ${fresh} not added yet.`;
}

/** The API's 400 for an unreachable address carries the HTTP client's error text. */
export function addErrorText(message: string, advanced: boolean): string {
	if (advanced || !/^Could not reach tuner/i.test(message)) return message;
	return 'No tuner answered at that address. Check it, and that the tuner is switched on.';
}

export interface RemoveConflict {
	recordings: number;
	capturing: number;
}

/** The API's 409 names the counts ("3 recording(s) on this tuner, 1 still
 *  capturing ...") and tells you to retry with ?force=true. */
export function parseRemoveConflict(message: string): RemoveConflict {
	const recordings = Number(/(\d+)\s+recording/.exec(message)?.[1] ?? 0);
	const capturing = Number(/(\d+)\s+still capturing/.exec(message)?.[1] ?? 0);
	return { recordings, capturing };
}

export function conflictText(name: string, c: RemoveConflict): string {
	const recs = c.recordings ? count(c.recordings, 'recording') : 'Recordings';
	const live = c.capturing
		? ` ${c.capturing} of them ${c.capturing === 1 ? 'is' : 'are'} recording right now and will stop.`
		: '';
	return `${recs} made on ${name} would be deleted along with their video files.${live}`;
}
