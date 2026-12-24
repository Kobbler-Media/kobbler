import type { LivetvFollowAiring, LivetvOnNow } from '#lib/api/types.js';
import type { GuideItem } from './bundle.js';
import {
	airState,
	bareChannel,
	fromEntry,
	type GuideChannel,
	type GuideProgramme
} from './guide.js';
import { words } from './titles.js';

/** Fewer followed shows than this and the row is filled out with suggestions. */
const FEW = 4;
const FULL = 6;

export interface Fav {
	title: string;
	programme: GuideProgramme;
	channel: { id: string; name: string; logo: string | null };
	/** Learned from what is watched, not followed. */
	suggested: boolean;
	reason: string | null;
}

/** A Favs card as the guide would list it, for when its row is not in the guide on screen. */
export function favTarget(f: Fav): { item: GuideItem; channel: GuideChannel } {
	const { start, end } = f.programme;
	return {
		item: { start, end, shows: [f.programme] },
		channel: bareChannel('tuner', f.channel.id, f.channel.name, f.channel.logo)
	};
}

export function airingProgramme(a: LivetvFollowAiring): GuideProgramme {
	const start = a.start_time ? Date.parse(a.start_time) : 0;
	return {
		id: a.entry_id ?? a.follow_id,
		channelId: a.channel.id,
		title: a.title,
		subtitle: a.subtitle,
		synopsis: a.description,
		start,
		end: a.end_time ? Date.parse(a.end_time) : start,
		image: a.image_url,
		tint: a.tint,
		genres: [],
		recording: null,
		seriesId: null
	};
}

export function pickFavs(
	airings: LivetvFollowAiring[],
	suggestions: LivetvOnNow | null,
	now: number
): Fav[] {
	const still = (f: Fav) => airState(f.programme, now) !== 'past';
	const live = (f: Fav) => airState(f.programme, now) === 'live';
	const favs = airings
		.filter((a) => a.source === 'tuner')
		.map((a): Fav => ({
			title: a.title,
			programme: airingProgramme(a),
			channel: { id: a.channel.id, name: a.channel.name, logo: a.channel.logo_url },
			suggested: false,
			reason: null
		}))
		.filter(still)
		.sort((a, b) => Number(live(b)) - Number(live(a)) || a.programme.start - b.programme.start);
	// Two follows ("NCIS" and "ncis") can name the same airing.
	const once = new Set<string>();
	const followed = favs.filter((f) => !once.has(f.programme.id) && once.add(f.programme.id));
	return followed.length < FEW ? fillOut(followed, suggestions, still) : followed;
}

function fillOut(
	followed: Fav[],
	suggestions: LivetvOnNow | null,
	still: (f: Fav) => boolean
): Fav[] {
	const favs = [...followed];
	const seen = new Set(favs.map((f) => words(f.title)));
	for (const i of (suggestions?.groups ?? []).flatMap((g) => g.items)) {
		if (favs.length >= FULL) break;
		const f: Fav = {
			title: i.guide.title,
			programme: fromEntry(i.guide),
			channel: { id: i.channel.id, name: i.channel.name, logo: i.channel.logo_url },
			suggested: true,
			reason: i.reason
		};
		if (!still(f) || seen.has(words(f.title))) continue;
		seen.add(words(f.title));
		favs.push(f);
	}
	return favs;
}
