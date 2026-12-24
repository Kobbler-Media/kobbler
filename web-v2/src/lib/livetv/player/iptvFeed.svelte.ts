import * as api from '#lib/api/index.js';
import type { IptvSession } from '#lib/api/iptv.js';
import type { IptvSource } from '#lib/api/types.js';
import { PlayerEngine } from '#lib/player/engine.svelte.js';
import { engineDeps } from '#lib/player/open.js';
import type { PlayRequest } from '#lib/player/request.js';
import type { LiveFeed } from './feed.js';
import { streamQuality } from './streamQuality.js';

/** A provider's channel. It cannot be rewound, and often has more than one stream. */
export class IptvFeed implements LiveFeed {
	readonly source = 'iptv';
	picture = $state(false);
	readonly engine: PlayerEngine;
	id = $state('');
	/** The stream picked by hand, or null for the server's own choice. */
	private picked = $state<string | null>(null);
	streams = $state.raw<IptvSource[]>([]);
	onleaving: (() => void) | null = null;
	/** What the server said about the channel when it started. */
	onopened: ((id: string, s: IptvSession) => void) | null = null;
	private listed = '';

	constructor(private req: PlayRequest) {
		this.picked = req.streamId;
		this.engine = new PlayerEngine({
			...engineDeps(req),
			open: async (o) => {
				const id = this.id;
				const s = await api.createIptvSession({
					channel_id: id,
					source_id: this.picked ?? undefined,
					capabilities: o.capabilities ?? api.detectCapabilities()
				});
				this.onopened?.(id, s);
				return s;
			}
		});
	}

	private get session(): IptvSession | null {
		return this.engine.session;
	}
	get request(): PlayRequest {
		return { ...this.req, id: this.id, streamId: this.picked };
	}
	get error() {
		return this.engine.error;
	}
	readonly busy = false;
	readonly held = false;
	get playing() {
		return this.engine.playing;
	}
	get stalled() {
		return this.engine.waiting && !this.engine.startHeld;
	}
	readonly at = null;
	/** The stream playing, once the server says which it chose. */
	get streamId(): string | null {
		return this.session?.source?.id ?? this.picked;
	}
	get streamCount(): number {
		return this.session?.source_count ?? this.streams.length;
	}
	get facts(): [string, string | null | undefined][] {
		const s = this.session;
		return [
			['session', s?.session_id.slice(0, 8)],
			[
				'stream',
				s?.source && [s.source.name, streamQuality(s.source.quality)].filter(Boolean).join(', ')
			],
			['provider', s?.source?.provider_name],
			['error', this.error]
		];
	}

	attach(video: HTMLVideoElement): () => void {
		const detach = this.engine.attach(video);
		const shown = () => (this.picture = true);
		video.addEventListener('loadeddata', shown);
		// Most providers allow one connection at a time.
		const bye = () => void this.engine.close();
		window.addEventListener('pagehide', bye);
		return () => {
			window.removeEventListener('pagehide', bye);
			video.removeEventListener('loadeddata', shown);
			detach();
		};
	}

	async tune(id: string) {
		const first = !this.id;
		if (!first) this.picked = null;
		this.id = id;
		await this.open(first);
	}

	/** Plays another stream of the same channel. */
	async pick(streamId: string) {
		this.picked = streamId;
		await this.open(false);
	}

	private async open(first: boolean) {
		this.onleaving?.();
		this.picture = false;
		await (first ? this.engine.open(0) : this.engine.reopen(0));
	}

	async loadStreams() {
		if (this.listed === this.id) return;
		const id = this.id;
		const list = await api.getIptvChannelSources(id);
		if (id !== this.id) return;
		this.streams = list;
		this.listed = id;
	}

	/** The stream to try once the one playing has failed, and its place in the list. */
	get nextStream(): { stream: IptvSource; number: number } | null {
		const list = this.streams;
		if (list.length < 2) return null;
		// A session that never opened did not say which one it tried: that is the first.
		const tried = Math.max(
			0,
			list.findIndex((s) => s.id === this.streamId)
		);
		const at = (tried + 1) % list.length;
		return { stream: list[at], number: at + 1 };
	}

	retry() {
		return this.engine.retry();
	}

	// The old session is closed before the new one opens, so there is nothing left to go back to.
	stay() {
		return null;
	}

	toggle() {
		this.engine.togglePlay();
	}

	seek() {}

	goLive() {
		if (!this.engine.playing) this.engine.play();
	}
}
