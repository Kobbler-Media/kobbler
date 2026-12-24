import * as api from '#lib/api/index.js';
import type { IptvSession } from '#lib/api/iptv.js';
import type { LivetvLease } from '#lib/api/types.js';
import { isShort } from '../bundle.js';
import { follows } from '../follows.svelte.js';
import { fromIptv, fromTuner, iptvProgramme, type GuideProgramme, type Source } from '../guide.js';
import { favRows, loadIptvRows, loadTunerRows, rowAt, rowOf, type LiveRow } from './liveRows.js';

const HOUR = 3_600_000;
const BACK = 6 * HOUR;
const AHEAD = 6 * HOUR;

/** What the player knows about channels: the list, and the hours around now on the one playing. */
export class LiveGuide {
	rows = $state.raw<LiveRow[]>([]);
	tuners = $state.raw<{ total: number; in_use: number; items: LivetvLease[] } | null>(null);
	private hours = $state.raw<{ id: string; programmes: GuideProgramme[] } | null>(null);

	constructor(
		readonly source: Source,
		rows: LiveRow[]
	) {
		this.rows = rows;
	}

	row(id: string, now: number): LiveRow | null {
		const r = rowOf(this.rows, id);
		return r && rowAt(r, now);
	}

	favs(now: number): LiveRow[] {
		return favRows(this.source, this.rows, follows.airings, now);
	}

	programmes(id: string): GuideProgramme[] {
		if (this.hours?.id === id) return this.hours.programmes;
		const r = rowOf(this.rows, id);
		return [r?.show, r?.next].filter((p) => !!p);
	}

	/** Favs can name a channel that is not among yours. */
	know(r: LiveRow) {
		if (!rowOf(this.rows, r.id)) this.rows = [...this.rows, { ...r, key: r.id }];
	}

	/** An IPTV session says what its channel is showing, fresher than the list does. */
	opened(id: string, s: IptvSession) {
		if (s.now === undefined) return;
		const show = s.now && iptvProgramme(s.now);
		const next = s.next ? iptvProgramme(s.next) : null;
		const catchupDays = s.has_catchup ? (s.catchup_days ?? 0) : null;
		this.rows = this.rows.map((r) =>
			r.id === id
				? { ...r, show, next, recordable: !!show, channel: { ...r.channel, catchupDays } }
				: r
		);
	}

	/** Advisory: without it the list and the bar keep what they have. */
	async refresh(id: string) {
		await Promise.allSettled([
			(this.source === 'tuner' ? loadTunerRows() : loadIptvRows(id)).then((r) => (this.rows = r)),
			this.loadHours(id)
		]);
	}

	/** What a rewind can reach. IPTV cannot rewind, so there only a run of short shows needs more than
	 *  what is on and next. */
	async loadHours(id: string) {
		if (this.source === 'iptv') {
			const r = rowOf(this.rows, id);
			if (![r?.show, r?.next].some((p) => p && isShort(p))) return void (this.hours = null);
		}
		const at = Date.now();
		const from = new Date(at - BACK).toISOString();
		const to = new Date(at + AHEAD).toISOString();
		const found =
			this.source === 'tuner'
				? fromTuner((await api.getLivetvGuide({ from, to, channel_ids: id })).channels)
				: fromIptv(
						(await api.getIptvEpgGrid({ from, to, channel_ids: id, enabled_only: false })).grid
					);
		this.hours = { id, programmes: found[0]?.programmes ?? [] };
	}

	async loadTuners() {
		if (this.source !== 'tuner') return;
		this.tuners = await api.getLivetvLeases().catch(() => null);
	}

	/** The channels the tuners are already on, which anyone can join. */
	joinable(now: number): LiveRow[] {
		const ids = new Set((this.tuners?.items ?? []).map((l) => rowOf(this.rows, l.channel_id)?.id));
		return this.rows.filter((r) => ids.has(r.id)).map((r) => rowAt(r, now));
	}
}
