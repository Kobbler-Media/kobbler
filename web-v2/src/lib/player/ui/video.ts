export function createVideo(): HTMLVideoElement {
	const video = document.createElement('video');
	video.playsInline = true;
	return video;
}
