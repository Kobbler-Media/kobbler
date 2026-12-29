// Keeps the screen on while reading. The browser drops the lock whenever the
// tab is hidden, so it is taken again when the page comes back.
export function holdWakeLock(): () => void {
	if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return () => {};
	let sentinel: WakeLockSentinel | null = null;
	let released = false;
	const take = async () => {
		if (released || sentinel || document.visibilityState !== 'visible') return;
		try {
			sentinel = await navigator.wakeLock.request('screen');
			sentinel.addEventListener('release', () => (sentinel = null));
		} catch {
			// Denied (battery saver, permissions): reading still works.
		}
	};
	const onVisible = () => void take();
	document.addEventListener('visibilitychange', onVisible);
	void take();
	return () => {
		released = true;
		document.removeEventListener('visibilitychange', onVisible);
		void sentinel?.release().catch(() => {});
	};
}
