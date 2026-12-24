import type { SkipSegment } from '#lib/api/types.js';
import type { CastEpisode } from './state.svelte.js';

/** What plays on the other screen. Kept as plain data, so a reload can pick it up again. */
export interface Handed {
	title: string;
	subtitle: string | null;
	art: string | null;
	/** Saves its place as this, or not at all for live TV and recordings. */
	saveAs: { type: 'movie' | 'episode'; id: string } | null;
	live: boolean;
	film: boolean;
	playHref: string;
	backHref: string;
	duration: number;
	segments: SkipSegment[];
	token: string;
	/** A playback session opened for the receiver alone. */
	sessionId: string | null;
}

export interface RemoteDeps {
	cast: { end: () => void; readonly lastTime: number | null };
	save: (as: NonNullable<Handed['saveAs']>, seconds: number) => Promise<unknown>;
	revoke: (token: string) => void;
	endSession: (id: string) => Promise<unknown>;
	hrefFor: (episodeId: string) => string;
	store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

const KEY = 'kobbler-casting';

/** Casting outlives the player: it closes, and this carries on above the pages. */
export class Remote {
	now = $state.raw<Handed | null>(null);
	expanded = $state(false);
	private letGo: (() => void) | null = null;

	constructor(private deps: RemoteDeps) {}

	/** `letGo` ends what the closed player left running because the receiver plays from it. */
	begin(handed: Handed, letGo: (() => void) | null) {
		this.finish(false);
		this.now = handed;
		this.letGo = letGo;
		this.remember();
	}

	/** After a reload the SDK joins the same receiver again, but knows nothing about the title. */
	restore(): boolean {
		try {
			this.now = JSON.parse(this.deps.store.getItem(KEY) ?? 'null') as Handed | null;
		} catch {
			this.now = null;
		}
		return this.now !== null;
	}

	/** Ends casting and leaves the video closed, with its place saved. */
	stop() {
		this.deps.cast.end();
		this.finish(true);
	}

	/** Ends casting and says where to carry on in this browser. */
	playHere(): string | null {
		const h = this.now;
		if (!h) return null;
		this.deps.cast.end();
		const at = this.deps.cast.lastTime;
		this.finish(true);
		if (h.live || at === null) return h.playHref;
		return `${h.playHref}${h.playHref.includes('?') ? '&' : '?'}from=${Math.floor(at)}`;
	}

	/** The receiver went away: turned off, or taken over by someone else. */
	lost() {
		this.finish(true);
	}

	follow(e: CastEpisode) {
		if (!this.now?.saveAs) return;
		this.now = {
			...this.now,
			title: e.showTitle,
			subtitle: [`S${e.seasonIdentifier} E${e.episodeIdentifier}`, e.title]
				.filter(Boolean)
				.join(' · '),
			saveAs: { type: 'episode', id: e.episodeId },
			playHref: this.deps.hrefFor(e.episodeId),
			segments: []
		};
		this.remember();
	}

	private remember() {
		try {
			this.deps.store.setItem(KEY, JSON.stringify(this.now));
		} catch {
			// Private mode: a reload just loses the small player.
		}
	}

	private finish(save: boolean) {
		const h = this.now;
		if (!h) return;
		const at = this.deps.cast.lastTime;
		if (save && h.saveAs && at) void this.deps.save(h.saveAs, Math.floor(at)).catch(() => {});
		this.deps.revoke(h.token);
		if (h.sessionId) void this.deps.endSession(h.sessionId).catch(() => {});
		this.letGo?.();
		this.letGo = null;
		this.now = null;
		this.expanded = false;
		this.deps.store.removeItem(KEY);
	}
}
