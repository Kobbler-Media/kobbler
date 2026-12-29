interface FsDocument {
	fullscreenElement?: Element | null;
	webkitFullscreenElement?: Element | null;
	exitFullscreen?: () => Promise<void>;
	webkitExitFullscreen?: () => void;
}
interface FsElement {
	requestFullscreen?: () => Promise<void>;
	webkitRequestFullscreen?: () => void;
}
interface FsVideo {
	webkitEnterFullscreen?: () => void;
	webkitExitFullscreen?: () => void;
	webkitDisplayingFullscreen?: boolean;
}

export function isFullscreen(doc: FsDocument, video?: FsVideo | null): boolean {
	return (
		!!(doc.fullscreenElement ?? doc.webkitFullscreenElement) || !!video?.webkitDisplayingFullscreen
	);
}

/**
 * The player container goes fullscreen where the browser allows it; iPhone
 * Safari only lets the <video> itself do so, through its native player.
 */
export async function toggleFullscreen(
	doc: FsDocument,
	container: FsElement,
	video: FsVideo | null
): Promise<void> {
	if (isFullscreen(doc, video)) {
		if (doc.exitFullscreen && doc.fullscreenElement) await doc.exitFullscreen();
		else if (doc.webkitExitFullscreen && doc.webkitFullscreenElement) doc.webkitExitFullscreen();
		else video?.webkitExitFullscreen?.();
		return;
	}
	if (container.requestFullscreen) await container.requestFullscreen();
	else if (container.webkitRequestFullscreen) container.webkitRequestFullscreen();
	else video?.webkitEnterFullscreen?.();
}

export function canFullscreen(container: FsElement, video: FsVideo | null): boolean {
	return !!(
		container.requestFullscreen ||
		container.webkitRequestFullscreen ||
		video?.webkitEnterFullscreen
	);
}
