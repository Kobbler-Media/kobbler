import { describe, expect, it } from 'vitest';
import { channelMark, fitMark, shownName, streamName } from './mark.js';

describe('channelMark', () => {
	it.each([
		['BBC One', 'BBC One', null],
		['UK: Sky Sports 1 FHD', 'Sky Sports 1', 'FHD'],
		['CA| TNT Sports 3 4K', 'TNT Sports 3', '4K'],
		['UK-NOWTV| TNT SPORT 2 FHD', 'TNT SPORT 2', 'FHD'],
		['DE - History HD', 'History', 'HD'],
		['[US] ESPN', '[US] ESPN', null],
		['US: ESPN (HD)', 'ESPN', 'HD'],
		['Sky News HEVC HD', 'Sky News', 'HEVC'],
		['ITV - Wales', 'ITV - Wales', null],
		['US| FOX 33 UTICA NY (WFXV)', 'FOX 33 UTICA NY (WFXV)', null],
		['4K| RELAX THE OCEAN ᵁᴴᴰ 3840P', 'RELAX THE OCEAN ᵁᴴᴰ 3840P', null],
		['UK| KIDZ ONLY! - DIRECT ᴴᴰ', 'KIDZ ONLY! - DIRECT', 'HD'],
		['SI| A KANAL ⱽᴵᴾ ᴿᴬᵂ', 'A KANAL', null],
		['UK: 5 SELECT ◉', '5 SELECT', null],
		['4k| NESN HDR/UHD/4K', 'NESN HDR', 'UHD'],
		['NHL | 14 -', 'NHL | 14 -', null],
		['HD', 'HD', null],
		['UK:', 'UK:', null]
	])('%s', (name, text, tag) => expect(channelMark(name)).toMatchObject({ text, tag }));
	it('gives one broadcaster one colour', () =>
		expect(channelMark('Sky News').hue).toBe(channelMark('UK: Sky Sports 1 HD').hue));
});

describe('shownName', () => {
	it('tidies an IPTV name and leaves an antenna one alone', () => {
		expect(shownName({ source: 'iptv', name: 'US| ABC HD' })).toBe('ABC');
		expect(shownName({ source: 'tuner', name: 'ABC HD' })).toBe('ABC HD');
	});
});

describe('streamName', () => {
	it.each([
		[
			'Next | A vs. B | all | 24-12-2026 | 04:00 (GMT) | 8K EXCLUSIVE | CA: SOCCER PPV 24',
			'CA: SOCCER PPV 24'
		],
		['US (ESPN+ 277) | Football: A vs. B (A vs. B) (2026-12-23 20:00:00)', 'US (ESPN+ 277)'],
		['NBA | Lakers', 'NBA | Lakers'],
		['NCAAM: A vs B @ Dec 23 8:00 PM :NCAAB  05', 'NCAAM: A vs B @ Dec 23 8:00 PM :NCAAB  05']
	])('%s', (name, want) => expect(streamName(name)).toBe(want));
});

describe('fitMark', () => {
	it.each([
		['E4', 1],
		['Sky News', 1],
		['National Geographic Wild', 2]
	])('%s in a small tile', (text, atLeast) => {
		const f = fitMark(text, 64, 40);
		expect(f.lines).toBeGreaterThanOrEqual(atLeast);
		expect(f.size).toBeGreaterThanOrEqual(10);
		expect(f.size * f.lines).toBeLessThanOrEqual(40);
	});
	it('never sets type smaller than can be read', () =>
		expect(fitMark('Antidisestablishmentarianism', 40, 24).size).toBe(10));
});
