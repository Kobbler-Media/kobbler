import type { AudioPlayer } from '#lib/state/audio.svelte.js';

/** Lock-screen and hardware-key controls. */
export function bindMediaSession(p: AudioPlayer): () => void {
	if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return () => {};
	const ms = navigator.mediaSession;
	const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
		['play', () => void p.play()],
		['pause', () => p.pause()],
		['seekbackward', (d) => p.skip(-(d.seekOffset ?? 15))],
		['seekforward', (d) => p.skip(d.seekOffset ?? 30)],
		['seekto', (d) => d.seekTime != null && p.seekGlobal(d.seekTime)],
		['previoustrack', () => jumpChapter(p, -1)],
		['nexttrack', () => jumpChapter(p, 1)]
	];
	for (const [action, fn] of handlers) {
		try {
			ms.setActionHandler(action, fn);
		} catch {
			// Older browsers reject actions they don't know.
		}
	}
	return () => {
		for (const [action] of handlers) {
			try {
				ms.setActionHandler(action, null);
			} catch {
				/* see above */
			}
		}
	};
}

export function syncMediaSession(p: AudioPlayer) {
	if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !p.book) return;
	const ms = navigator.mediaSession;
	ms.metadata = new MediaMetadata({
		title: p.chapter?.title ?? p.book.title,
		artist: p.book.narrator ?? p.book.author ?? '',
		album: p.book.title,
		artwork: p.book.cover ? [{ src: p.book.cover, sizes: '512x512' }] : []
	});
	ms.playbackState = p.playing ? 'playing' : 'paused';
	const total = p.total;
	if (total > 0 && isFinite(total)) {
		try {
			ms.setPositionState({
				duration: total,
				playbackRate: p.rate,
				position: Math.min(p.globalTime, total)
			});
		} catch {
			/* position outside duration while a new file loads */
		}
	}
}

/** Previous goes to the start of the chapter first, like every player does,
 *  unless the chapter only just began. */
export function jumpChapter(p: AudioPlayer, dir: -1 | 1) {
	const list = p.visibleChapters;
	const cur = p.chapter;
	if (!cur || list.length === 0) return p.skip(dir * 30);
	const i = list.findIndex((c) => c.id === cur.id);
	if (dir < 0 && p.time - cur.start_seconds > 5) return p.seekFile(cur.file_id, cur.start_seconds);
	const next = list[i + dir];
	if (next) p.seekFile(next.file_id, next.start_seconds);
}
