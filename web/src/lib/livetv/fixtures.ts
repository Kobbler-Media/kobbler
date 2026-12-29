import type { GuideChannel, GuideProgramme } from './guide.js';

/** Test data for the guide's logic. */
export const programme = (p: Partial<GuideProgramme> = {}): GuideProgramme => ({
	id: 'p',
	channelId: 'c',
	title: 'Programme',
	subtitle: null,
	synopsis: null,
	start: 0,
	end: 3_600_000,
	image: null,
	tint: null,
	genres: [],
	recording: null,
	seriesId: null,
	...p
});

export const channel = (c: Partial<GuideChannel> = {}): GuideChannel => ({
	id: 'c',
	name: 'Channel',
	number: null,
	logo: null,
	source: 'tuner',
	group: null,
	catchupDays: null,
	alternates: [],
	...c
});
