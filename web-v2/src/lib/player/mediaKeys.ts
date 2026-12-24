type Handlers = Partial<Record<MediaSessionAction, MediaSessionActionHandler | null>>;

/** What the lock screen, the keyboard's media keys and headphones show and do. */
export function mediaKeys(
	about: { title: string; artist?: string | null; art?: string | null },
	handlers: Handlers
): () => void {
	if (!('mediaSession' in navigator)) return () => {};
	const session = navigator.mediaSession;
	session.metadata = new MediaMetadata({
		title: about.title,
		artist: about.artist ?? undefined,
		artwork: about.art ? [{ src: about.art }] : []
	});
	const set = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
		try {
			session.setActionHandler(action, fn);
		} catch {
			// Not every browser knows every action.
		}
	};
	const all = Object.entries(handlers) as [MediaSessionAction, MediaSessionActionHandler | null][];
	for (const [action, fn] of all) set(action, fn);
	return () => {
		session.metadata = null;
		for (const [action] of all) set(action, null);
	};
}
