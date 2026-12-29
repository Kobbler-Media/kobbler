import type { CuePlacement, FrameRect, PictureArea } from '../pictureCrop.js';
import { cropArea, cuePlacement, frameStyle, resolveFit, videoFrameRect } from '../pictureCrop.js';
import { prefs } from '../prefs.svelte.js';
import type { PlayerLayout } from './layout.svelte.js';

interface Picture {
	/** The video's own size. */
	width: number;
	height: number;
	/** What of it is picture and not black bar. */
	area?: PictureArea | null;
	/** The format of the subtitles showing. */
	subtitles?: string | null;
	brightness: number;
}

/** Shapes the video the way the viewer likes it. Call while a component initialises.
 *  `oncues` hears where subtitles sit when the bars are cut off. */
export function shapePicture(
	video: HTMLVideoElement,
	layout: PlayerLayout,
	picture: () => Picture,
	oncues?: (at: CuePlacement | null) => void
) {
	const shape = $derived.by(() => {
		const { width, height, area = null, subtitles = null } = picture();
		const crop = prefs.trimBars ? cropArea(area, subtitles) : null;
		const fit = resolveFit(
			prefs.aspect,
			width * (crop?.width ?? 1),
			height * (crop?.height ?? 1),
			layout.width,
			layout.height
		);
		const frame: FrameRect | null = crop
			? videoFrameRect(fit, width, height, layout.width, layout.height, crop)
			: null;
		return { fit, frame };
	});
	$effect(() => {
		const { fit, frame } = shape;
		video.style.cssText = frame
			? `inset: auto; max-width: none; ${frameStyle(frame)}`
			: `object-fit: ${fit}`;
		const { brightness } = picture();
		if (brightness < 1) video.style.filter = `brightness(${brightness})`;
	});
	$effect(() => {
		oncues?.(shape.frame && cuePlacement(shape.frame, layout.width, layout.height));
	});
	$effect(() => {
		video.volume = prefs.volume;
		video.muted = prefs.muted;
	});
}
