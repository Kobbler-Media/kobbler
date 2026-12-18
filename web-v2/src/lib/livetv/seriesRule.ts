import type { LivetvClashAction, LivetvSeriesRule, LivetvSeriesRuleInput } from '#lib/api/types.js';

export const BLANK_RULE: LivetvSeriesRuleInput = {
	series_id: '',
	title: '',
	enabled: true,
	channel_ids: [],
	weekdays: [],
	window_start: null,
	window_end: null,
	new_only: true,
	min_season: null,
	keep_count: null,
	keep_until: null,
	padding_before_secs: 120,
	padding_after_secs: 360,
	on_clash: 'move',
	priority: 0
};

export function toInput(r: LivetvSeriesRule): LivetvSeriesRuleInput {
	return {
		series_id: r.series_id,
		title: r.title,
		enabled: r.enabled,
		channel_ids: [...r.channel_ids],
		weekdays: [...r.weekdays],
		window_start: r.window_start,
		window_end: r.window_end,
		new_only: r.new_only,
		min_season: r.min_season,
		keep_count: r.keep_count,
		keep_until: r.keep_until,
		padding_before_secs: r.padding_before_secs,
		padding_after_secs: r.padding_after_secs,
		on_clash: r.on_clash,
		priority: r.priority
	};
}

export function ruleProblem(d: LivetvSeriesRuleInput): string | null {
	if (!d.title.trim()) return 'Give the rule a title.';
	if (!d.series_id.trim()) return 'A series rule needs the guide series it follows.';
	if (!d.channel_ids.length) return 'Pick at least one channel.';
	if ((d.window_start == null) !== (d.window_end == null))
		return 'Set both ends of the time window, or neither.';
	return null;
}

export type EpisodeMode = 'new' | 'all' | 'season';

export function episodeMode(d: LivetvSeriesRuleInput): EpisodeMode {
	return d.min_season != null ? 'season' : d.new_only ? 'new' : 'all';
}

export function withEpisodeMode(
	d: LivetvSeriesRuleInput,
	mode: EpisodeMode
): LivetvSeriesRuleInput {
	if (mode === 'new') return { ...d, new_only: true, min_season: null };
	if (mode === 'all') return { ...d, new_only: false, min_season: null };
	return { ...d, new_only: false, min_season: d.min_season ?? 1 };
}

export function toggled<T>(list: T[], v: T): T[] {
	return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const CLASH: { id: LivetvClashAction; label: string }[] = [
	{ id: 'move', label: 'Record a later airing' },
	{ id: 'drop', label: 'Skip it' },
	{ id: 'ask', label: 'Ask me' }
];

/** One line describing when and what a rule records. */
export function ruleSummary(
	d: LivetvSeriesRuleInput,
	channelName: (id: string) => string | undefined
): string {
	const days =
		d.weekdays.length === 0 || d.weekdays.length === 7
			? 'Any day'
			: [...d.weekdays]
					.sort((a, b) => a - b)
					.map((x) => WEEKDAYS[x])
					.join(', ');
	const when =
		d.window_start && d.window_end
			? `${d.window_start.slice(0, 5)} to ${d.window_end.slice(0, 5)}`
			: null;
	const mode = episodeMode(d);
	const eps =
		mode === 'new'
			? 'New episodes'
			: mode === 'all'
				? 'Every episode'
				: `Season ${d.min_season} on`;
	const names = d.channel_ids.map(channelName).filter(Boolean) as string[];
	const chans =
		names.length > 2
			? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
			: names.join(', ');
	return [days, when, eps, chans || null].filter(Boolean).join(' · ');
}
