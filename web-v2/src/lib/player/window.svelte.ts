import { toasts } from '@koblibs/ui';
import { canFullscreen, isFullscreen, toggleFullscreen } from './fullscreen.js';
import { onTurn } from './rotation.js';
import { isPhone } from './ui/thumb.js';

type AnyVideo = Parameters<typeof canFullscreen>[1];

// The page is what goes full screen, and it stays so from one episode's player to the next.
let byTurn = false;
let open = 0;

function lockLandscape() {
	// Desktops and iPhones refuse, by throwing or by rejecting.
	void (async () => screen.orientation.lock('landscape'))().catch(() => {});
}
function unlock() {
	try {
		screen.orientation?.unlock();
	} catch {
		// Nothing was locked.
	}
}

/** Full screen and picture in picture, as far as this browser has them. */
export class PlayerWindow {
	fullscreen = $state(false);
	pip = $state(false);
	canFullscreen = $state(false);
	canPip = $state(false);
	private video: HTMLVideoElement | null = null;

	attach(video: HTMLVideoElement): () => void {
		this.video = video;
		open++;
		// The small window stays open from one episode's player to the next.
		this.pip = document.pictureInPictureElement === video;
		this.canPip =
			!!document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function';
		this.canFullscreen = canFullscreen(document.documentElement, video as AnyVideo);
		const sync = () => {
			this.fullscreen = isFullscreen(document, video as AnyVideo);
			if (!this.fullscreen) {
				byTurn = false;
				unlock();
			} else if (!byTurn) lockLandscape(); // Locked, the phone could not be turned back to leave.
		};
		const pipIn = () => (this.pip = true);
		const pipOut = () => (this.pip = false);
		const on: [EventTarget | undefined, string, () => void][] = [
			[document, 'fullscreenchange', sync],
			[document, 'webkitfullscreenchange', sync],
			[video, 'webkitbeginfullscreen', sync],
			[video, 'webkitendfullscreen', sync],
			[video, 'enterpictureinpicture', pipIn],
			[video, 'leavepictureinpicture', pipOut],
			[screen.orientation, 'change', () => void this.turned(video)]
		];
		sync();
		for (const [target, name, fn] of on) target?.addEventListener(name, fn);
		return () => {
			for (const [target, name, fn] of on) target?.removeEventListener(name, fn);
			this.video = null;
			open--;
			// The next episode's player attaches in the same breath.
			queueMicrotask(() => {
				if (open) return;
				if (byTurn && isFullscreen(document)) void toggleFullscreen(document, {}, null);
				unlock();
			});
		};
	}

	toggleFullscreen = async () => {
		try {
			await toggleFullscreen(document, document.documentElement, this.video as AnyVideo);
		} catch (e) {
			toasts.error('Full screen is not available here', e);
		}
	};

	togglePip = async () => {
		try {
			if (document.pictureInPictureElement) await document.exitPictureInPicture();
			else await this.video?.requestPictureInPicture();
		} catch (e) {
			toasts.error('Picture in picture is not available here', e);
		}
	};

	private async turned(video: HTMLVideoElement) {
		const page = document.documentElement;
		const does = onTurn({
			landscape: screen.orientation.type.startsWith('landscape'),
			phone: isPhone(innerWidth, innerHeight, true) && matchMedia('(pointer: coarse)').matches,
			playing: !video.paused && !video.ended,
			pip: this.pip,
			fullscreen: this.fullscreen,
			byTurn
		});
		// An iPhone only has its own player's full screen, which would lose these controls.
		if (!does || !canFullscreen(page, null)) return;
		if (does === 'enter') byTurn = true;
		await toggleFullscreen(document, page, null).catch(() => {
			if (does === 'enter') byTurn = false;
		});
	}
}
