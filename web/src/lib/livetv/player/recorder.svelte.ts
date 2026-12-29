import { toasts } from '@koblibs/ui';
import * as api from '#lib/api/index.js';
import type { IptvRecordingInfo } from '#lib/api/iptv.js';
import { clock } from '../guide.js';
import { toggleRecording } from '../record.js';
import { IptvFeed } from './iptvFeed.svelte.js';
import type { LiveGuide } from './liveGuide.svelte.js';
import type { LiveRow } from './liveRows.js';
import type { TunerFeed } from './tunerFeed.svelte.js';

/** Recording from the player: the channel on screen, or a line of the list. */
export class Recorder {
	busy = $state(false);
	/** The IPTV recordings that are running: their guide does not say. */
	private iptv = $state.raw<IptvRecordingInfo[]>([]);

	constructor(
		private feed: TunerFeed | IptvFeed,
		private guide: LiveGuide,
		private now: () => number
	) {}

	/** The recording of the channel on screen, and when it ends if that is known. */
	readonly on = $derived.by((): { id: string; until: number | null } | null => {
		if (this.feed instanceof IptvFeed) return this.running(this.feed.id);
		const show = this.guide.row(this.feed.id, this.now())?.show;
		const { recording: mine, recordingId } = this.feed.tuner;
		if (mine) return { id: mine.id, until: mine.guide_id ? Date.parse(mine.scheduled_end) : null };
		const other = show?.recording;
		if (recordingId)
			return { id: recordingId, until: other?.id === recordingId ? show!.end : null };
		return show && other?.status === 'recording' ? { id: other.id, until: show.end } : null;
	});

	/** The recording of a line of the list. */
	of(r: LiveRow): { id: string } | null {
		if (r.on && r.id === this.feed.id) return this.on;
		if (this.feed instanceof IptvFeed) return r.on ? this.running(r.id) : null;
		return r.show?.recording ?? null;
	}

	private running(channelId: string) {
		// Padding runs on past the listed end.
		const left = (r: IptvRecordingInfo) => Date.parse(r.end_time) > this.now();
		const r = this.iptv.find(
			(x) => x.channel_id === channelId && (x.status === 'recording' || left(x))
		);
		return r ? { id: r.id, until: left(r) ? Date.parse(r.end_time) : null } : null;
	}

	/** Advisory: without it a recording started elsewhere is not shown. */
	async load() {
		if (!(this.feed instanceof IptvFeed)) return;
		const found = await api.getIptvRecordings('recording').catch(() => null);
		if (!found) return;
		// One asked for here is still on its way to starting.
		const coming = this.iptv.filter(
			(r) => r.status === 'scheduled' && !found.some((f) => f.id === r.id)
		);
		this.iptv = [...found, ...coming];
	}

	async toggle() {
		if (this.busy) return;
		const on = this.on;
		this.busy = true;
		try {
			if (on) await this.stop(on.id);
			else if (this.feed instanceof IptvFeed) await this.recordIptv(this.feed.id);
			else await this.recordTuner(this.feed);
		} catch (e) {
			toasts.error(on ? 'Could not stop the recording' : 'Could not start the recording', e);
		} finally {
			this.busy = false;
		}
	}

	/** One line of the list that is not on screen. */
	async toggleRow(r: LiveRow) {
		const running = r.on ? this.of(r) : null;
		if (running) {
			this.busy = true;
			await this.stop(running.id).catch((e) => toasts.error('Could not stop the recording', e));
			this.busy = false;
		} else if (r.show && (await toggleRecording(r.show, r.channel)))
			await Promise.all([this.guide.refresh(this.feed.id), this.load()]);
	}

	private async stop(id: string) {
		let kept = true;
		if (this.feed instanceof IptvFeed) {
			kept = (await api.stopIptvRecording(id)).status !== 'cancelled';
			this.iptv = this.iptv.filter((r) => r.id !== id);
		} else if (this.feed.tuner.recordingId === id) await this.feed.tuner.stopRecording();
		else await api.stopLivetvRecording(id);
		toasts.show(
			kept
				? 'Recording stopped. What was recorded is kept.'
				: 'Cancelled. Nothing was recorded yet.'
		);
		await this.guide.refresh(this.feed.id);
	}

	private async recordTuner(feed: TunerFeed) {
		const r = await feed.tuner.record();
		const since = clock(feed.tuner.session?.buffer_start_time ?? Date.now());
		toasts.show(`Recording ${r.title}. Everything since ${since} is already in it.`);
	}

	private async recordIptv(id: string) {
		const show = this.guide.row(id, this.now())?.show;
		if (!show)
			return void toasts.show(
				'The guide has nothing on now. Record a time slot from the channel page.'
			);
		this.iptv = [...this.iptv, await api.recordFromEpg({ epg_id: show.id })];
		toasts.show(`Recording ${show.title}`);
	}
}
