import { toasts } from '@koblibs/ui';
import { canFullscreen, isFullscreen, toggleFullscreen } from './fullscreen.js';

type AnyVideo = Parameters<typeof canFullscreen>[1];

/** Full screen and picture in picture, as far as this browser has them. */
export class PlayerWindow {
	fullscreen = $state(false);
	pip = $state(false);
	canFullscreen = $state(false);
	canPip = $state(false);
	private video: HTMLVideoElement | null = null;

	attach(video: HTMLVideoElement): () => void {
		this.video = video;
		this.canPip =
			!!document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function';
		this.canFullscreen = canFullscreen(document.documentElement, video as AnyVideo);
		const sync = () => (this.fullscreen = isFullscreen(document, video as AnyVideo));
		const pipIn = () => (this.pip = true);
		const pipOut = () => (this.pip = false);
		const on: [EventTarget, string, () => void][] = [
			[document, 'fullscreenchange', sync],
			[video, 'webkitbeginfullscreen', sync],
			[video, 'webkitendfullscreen', sync],
			[video, 'enterpictureinpicture', pipIn],
			[video, 'leavepictureinpicture', pipOut]
		];
		sync();
		for (const [target, name, fn] of on) target.addEventListener(name, fn);
		return () => {
			for (const [target, name, fn] of on) target.removeEventListener(name, fn);
			this.video = null;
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
}
