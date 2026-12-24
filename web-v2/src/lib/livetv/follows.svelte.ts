import { toasts } from '@koblibs/ui';
import * as api from '#lib/api/index.js';
import type { LivetvFollow, LivetvFollowAiring, LivetvFollowMatch } from '#lib/api/types.js';
import { followsOf } from './follows.js';

const HOURS_AHEAD = 48;

/** The shows and teams this person follows, shared by every star on the Live TV pages. */
class Follows {
	items = $state.raw<LivetvFollow[]>([]);
	/** What is on, or next, for each of them. */
	airings = $state.raw<LivetvFollowAiring[]>([]);
	loaded = $state(false);
	failed = $state(false);

	async load() {
		try {
			const [follows, airings] = await Promise.all([
				api.getLivetvFollows(),
				api.getLivetvFollowAirings(HOURS_AHEAD)
			]);
			this.items = follows.items;
			this.airings = airings.items;
			this.loaded = true;
			this.failed = false;
		} catch {
			this.failed = true;
		}
	}

	has(title: string): boolean {
		return followsOf(this.items, title).length > 0;
	}

	async add(term: string, match: LivetvFollowMatch) {
		try {
			const made = await api.createLivetvFollow(term, match);
			this.items = [...this.items.filter((f) => f.id !== made.id), made];
			await this.load();
		} catch (e) {
			toasts.error(`Could not follow ${term}`, e);
		}
	}

	async remove(gone: LivetvFollow[]) {
		try {
			await Promise.all(gone.map((f) => api.deleteLivetvFollow(f.id)));
			this.items = this.items.filter((f) => !gone.includes(f));
			await this.load();
		} catch (e) {
			toasts.error(`Could not stop following ${gone[0].term}`, e);
		}
	}

	/** A star can be lit by a wider follow ("motogp"), so unlighting it says what went. */
	async toggle(title: string, match: LivetvFollowMatch) {
		const lit = followsOf(this.items, title);
		if (!lit.length) return this.add(title, match);
		await this.remove(lit);
		const wider = lit.filter((f) => f.term !== title).map((f) => f.term);
		if (wider.length) toasts.show(`Stopped following ${wider.join(', ')}`);
	}
}

export const follows = new Follows();
