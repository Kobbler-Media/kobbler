import { toasts } from '@koblibs/ui';
import * as api from '#lib/api/index.js';
import { clock } from '../guide.js';
import { toggleRecording } from '../record.js';
import { IptvFeed } from './iptvFeed.svelte.js';
import { recordIptvNow } from './iptvRecord.js';
import type { LiveGuide } from './liveGuide.svelte.js';
import type { LiveRow } from './liveRows.js';
import type { TunerFeed } from './tunerFeed.svelte.js';

/** Recording from the player: the channel on screen, or a line of the list. */
export class Recorder {
	busy = $state(false);
	private iptv = $state<{ id: string; until: number } | null>(null);

	constructor(
		private feed: TunerFeed | IptvFeed,
		private guide: LiveGuide,
		private now: () => number
	) {}

	/** The recording of the channel on screen, and when it ends if that is known. */
	readonly on = $derived.by((): { id: string; until: number | null } | null => {
		if (this.feed instanceof IptvFeed) {
			const r = this.iptv;
			return r && r.id === this.feed.id && r.until > this.now() ? r : null;
		}
		const show = this.guide.row(this.feed.id, this.now())?.show;
		const mine = this.feed.tuner.recording;
		if (mine && (mine.status === 'recording' || mine.status === 'scheduled'))
			return { id: mine.id, until: mine.guide_id ? Date.parse(mine.scheduled_end) : null };
		const other = show?.recording;
		return show && other?.status === 'recording' ? { id: other.id, until: show.end } : null;
	});

	/** An IPTV recording can only be deleted, file and all, so it is left to run. */
	get canStop() {
		return this.feed.source === 'tuner';
	}

	async toggle() {
		if (this.busy || (this.on && !this.canStop)) return;
		this.busy = true;
		try {
			if (this.on) await this.stop(this.on.id);
			else if (this.feed instanceof IptvFeed) await this.recordIptv(this.feed.id);
			else await this.recordTuner(this.feed);
		} catch (e) {
			toasts.error(this.on ? 'Could not stop the recording' : 'Could not start the recording', e);
		} finally {
			this.busy = false;
		}
	}

	/** One line of the list that is not on screen. */
	async toggleRow(r: LiveRow) {
		if (!r.show) return;
		const running = r.on ? r.show.recording : null;
		if (running) {
			this.busy = true;
			await this.stop(running.id).catch((e) => toasts.error('Could not stop the recording', e));
			this.busy = false;
		} else if (await toggleRecording(r.show, r.channel)) await this.guide.refresh(this.feed.id);
	}

	private async stop(id: string) {
		if (!(this.feed instanceof IptvFeed) && this.feed.tuner.recording?.id === id)
			await this.feed.tuner.stopRecording();
		else await api.stopLivetvRecording(id);
		toasts.show('Recording stopped. What was recorded is kept.');
		await this.guide.refresh(this.feed.id);
	}

	private async recordTuner(feed: TunerFeed) {
		const r = await feed.tuner.record();
		const since = clock(feed.tuner.session?.buffer_start_time ?? Date.now());
		toasts.show(`Recording ${r.title}. Everything since ${since} is already in it.`);
	}

	private async recordIptv(id: string) {
		const p = await recordIptvNow(id);
		if (!p)
			return void toasts.show(
				'The guide has nothing on now. Record a time slot from the channel page.'
			);
		this.iptv = { id, until: p.end };
		toasts.show(`Recording ${p.title}`);
	}
}
