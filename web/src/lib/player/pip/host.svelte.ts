import type { Component, ComponentProps } from 'svelte';
import type Player from '../Player.svelte';
import type { PlayRequest } from '../request.js';
import { createVideo } from '../ui/video.js';
import { placeOf } from './place.js';

type PlayerProps = ComponentProps<typeof Player>;

export interface Showing extends Pick<PlayerProps, 'req' | 'meta' | 'backHref' | 'backLabel'> {
	/** Tells one opening of the player from the next. */
	key: string;
	/** The address names a place to start, so what plays already is not what was asked for. */
	fresh: boolean;
	Player: Component<PlayerProps>;
}

interface Held extends Showing {
	mount: number;
	video: HTMLVideoElement;
}

interface SmallWindow {
	active: () => boolean;
	exit: () => void;
}

/**
 * Browsers close picture in picture when its video leaves the document, so the video and its player
 * are mounted beside the pages and not in one. The play page says what to show; when it goes while
 * the small window is open, the player stays, hidden. An episode that follows another there gets
 * its video element, because only a click may open a new window.
 */
export class PlayerHost {
	held = $state.raw<Held | null>(null);
	/** Playing in the small window while another page is open. */
	away = $state(false);
	/** What it was first opened with; a Discover title goes by its library address later. */
	private opened: PlayRequest | null = null;
	private library: PlayRequest | null = null;
	private mounts = 0;

	constructor(
		private small: SmallWindow,
		private newVideo: () => HTMLVideoElement
	) {}

	/** Where the player for what is held lives. */
	get place(): string | null {
		return this.held && placeOf(this.library ?? this.held.req);
	}

	show(s: Showing) {
		const held = this.held;
		const at = placeOf(s.req);
		const rejoins =
			this.away && !s.fresh && !!held && (at === this.place || at === placeOf(this.opened!));
		if (held && (rejoins || (!this.away && held.key === s.key))) {
			this.held = { ...held, ...s };
		} else if (held && !this.away && this.small.active()) {
			this.mount(s, held.video);
		} else {
			this.end();
			this.mount(s, this.newVideo());
		}
		this.away = false;
		if (rejoins) this.small.exit();
	}

	/** Plays the next one in the small window, over whatever page is open. */
	follow(s: Showing) {
		if (this.held && this.away) this.mount(s, this.held.video);
	}

	private mount(s: Showing, video: HTMLVideoElement) {
		this.opened = s.req;
		this.library = null;
		this.held = { ...s, video, mount: ++this.mounts };
	}

	/** The first stream of a Discover title put it in the library. */
	added(id: string) {
		if (!this.held) return;
		this.library = {
			...this.held.req,
			id,
			debrid: { discover: null, season: null, episode: null }
		};
	}

	/** The play page is gone. */
	left() {
		if (this.held && this.small.active()) this.away = true;
		else this.end();
	}

	end() {
		// Not every browser closes the window of a video that is gone.
		if (this.held && this.small.active()) this.small.exit();
		this.held = null;
		this.opened = null;
		this.library = null;
		this.away = false;
	}
}

export const playerHost = new PlayerHost(
	{
		active: () => !!document.pictureInPictureElement,
		exit: () => void document.exitPictureInPicture().catch(() => {})
	},
	createVideo
);
