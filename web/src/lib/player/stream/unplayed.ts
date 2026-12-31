const STORE = 'kobbler.unplayed-streams';

/** Streams picked by hand that never played, so they come last: remembered for as long as the tab. */
export type UnplayedPicks = Pick<Set<string>, 'has' | 'add' | 'delete'>;

function saved(): string[] {
	try {
		const keys: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? '[]');
		return Array.isArray(keys) ? keys : [];
	} catch {
		return [];
	}
}

export function unplayedPicks(): UnplayedPicks {
	const keys = new Set(saved());
	const save = () => {
		try {
			sessionStorage.setItem(STORE, JSON.stringify([...keys]));
		} catch {
			return;
		}
	};
	return {
		has: (key) => keys.has(key),
		add(key) {
			keys.add(key);
			save();
			return keys;
		},
		delete(key) {
			const had = keys.delete(key);
			if (had) save();
			return had;
		}
	};
}
