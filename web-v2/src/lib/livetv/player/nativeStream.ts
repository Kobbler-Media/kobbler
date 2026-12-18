const LOST = 'The channel stopped sending a picture. Try again, or pick another channel.';

// Native HLS (Safari) and direct streams fail only through the element's error event; hls.js has its own path.
export function playNative(
	el: HTMLVideoElement,
	url: string,
	onFatal: (message: string) => void
): () => void {
	const onError = () => onFatal(LOST);
	el.addEventListener('error', onError);
	el.src = url;
	void el.play().catch(() => {});
	return () => el.removeEventListener('error', onError);
}
