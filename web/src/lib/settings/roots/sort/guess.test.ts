import { describe, expect, it } from 'vitest';
import { guessFile, isRandomName, nameShape } from './guess.js';

describe('guessFile for TV', () => {
	it.each([
		['Downloads/fawlty.towers.s01e03.dvdrip.xvid-saints.avi', 'Fawlty Towers', null, 1, [3]],
		['Downloads/Fawlty Towers 2x05.mp4', 'Fawlty Towers', null, 2, [5]],
		['Downloads/Peep Show Series 4 Episode 2.mp4', 'Peep Show', null, 4, [2]],
		['Downloads/peep.show.501.hdtv.avi', 'Peep Show', null, 5, [1]],
		['Downloads/father_ted_s2e10.avi', 'Father Ted', null, 2, [10]],
		['Band.of.Brothers.S01E01E02.1080p.mkv', 'Band of Brothers', null, 1, [1, 2]],
		['Scrubs.S01E01-E03.mkv', 'Scrubs', null, 1, [1, 2, 3]],
		['Scrubs (2001) - S02E04 - My Big Mouth.mkv', 'Scrubs', 2001, 2, [4]],
		['Shows/The IT Crowd (2006)/Season 01/The IT Crowd - S01E01.mkv', 'The IT Crowd', 2006, 1, [1]],
		['Old/Backup 2014/TV/Firefly/01.avi', 'Firefly', null, null, []],
		['Old/TV/Firefly/Season 1/ep3.avi', 'Firefly', null, 1, [3]],
		['[Group] Frieren - 07 (1080p).mkv', 'Frieren', null, null, [7]],
		['Show.Name.720p.WEB.S01E02.mkv', 'Show Name', null, 1, [2]]
	])('%s', (path, title, year, season, episodes) => {
		expect(guessFile(path, 'tv')).toMatchObject({ title, year, season, episodes });
	});

	it.each([
		['Season 01/S01E01.mkv', 'numbered', 1, [1]],
		['Downloads/ep3.mkv', 'numbered', null, [3]],
		['Downloads/VID_20190108_112211.mp4', 'camera', null, []],
		['Downloads/a8f3c2d1b09e.mkv', 'random', null, []],
		['Downloads/disc2_t00.mkv', 'numbered', null, []]
	])('%s has no title, never a made-up one', (path, nameless, season, episodes) => {
		expect(guessFile(path, 'tv')).toMatchObject({ title: null, nameless, season, episodes });
	});
});

it.each([
	['Backyard Cup/Season 2025/Backyard Cup S2025E02.mkv', 'Backyard Cup', 2025, [2]],
	['Backyard Cup/Season 2025/Round ep3.mkv', 'Round', 2025, [3]],
	['Backyard Cup/Season 2025/Final.mkv', 'Backyard Cup', null, []],
	['Backyard Cup Season 2025 Episode 4.mkv', 'Backyard Cup', 2025, [4]]
])('seasons named by year: %s', (path, title, season, episodes) => {
	expect(guessFile(path, 'sport')).toMatchObject({ title, season, episodes });
});

describe('guessFile for films', () => {
	it.each([
		['dump/The.Matrix.1999.1080p.BluRay.x264-GRP.mkv', 'The Matrix', 1999],
		['Films/Alien (1979)/Alien (1979).mkv', 'Alien', 1979],
		['dump/rocky.avi', 'Rocky', null],
		['1917.2019.2160p.mkv', '1917', 2019],
		['2001 A Space Odyssey (1968).mkv', '2001 A Space Odyssey', 1968],
		['Films/Heat (1995)/movie.mkv', 'Heat', 1995]
	])('%s', (path, title, year) => {
		expect(guessFile(path, 'movie')).toMatchObject({ title, year });
	});
	it('reads nothing from a camera clip', () => {
		expect(guessFile('dump/home movies/DSC_0003.mp4', 'movie')).toMatchObject({
			title: null,
			nameless: 'camera'
		});
	});
});

it.each([
	['0335b4001412', true],
	['x7Gq2Lp9Zt4', true],
	['fargo', false],
	['Terminator 2', false],
	['disc2_t00', false]
])('isRandomName(%s)', (s, want) => expect(isRandomName(s)).toBe(want));

it.each([
	['VID_20190108_112211.mp4', 'VID_20200202_101010.mp4', true],
	['a8f3c2d1b09e.mkv', '0335b4001412.mp4', true],
	['ep3.mkv', 'disc2_t00.mkv', false]
])('%s and %s share a shape: %s', (a, b, want) => expect(nameShape(a) === nameShape(b)).toBe(want));
