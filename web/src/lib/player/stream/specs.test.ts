import { expect, it } from 'vitest';
import { hdrLabel, sourceLabel, specLabel } from './specs.js';

it.each([
	['avc', 'H.264'],
	['hevc', 'HEVC'],
	['av1', 'AV1'],
	['vc1', 'VC-1'],
	['ddp', 'DD+'],
	['dd', 'DD'],
	['atmos', 'Atmos'],
	['truehd', 'TrueHD'],
	['dts-x', 'DTS:X'],
	['dts-hd.ma', 'DTS-HD MA'],
	['aac', 'AAC'],
	['DD+ 5.1', 'DD+ 5.1']
])('%s is written %s', (raw, label) => expect(specLabel(raw)).toBe(label));

it.each([
	[{ is_hdr: true }, 'HDR'],
	[{ is_hdr: true, is_hdr10: true }, 'HDR10'],
	[{ is_hdr: true, is_hdr10plus: true }, 'HDR10+'],
	[{ is_hdr: true, is_hlg: true }, 'HLG'],
	[{ is_hdr: true, is_dolby_vision: true }, 'DV'],
	[{ is_hdr: true, is_dolby_vision: true, is_hdr10: true }, 'DV HDR10'],
	[{}, '']
])('%o is %s', (quality, label) => expect(hdrLabel(quality)).toBe(label));

it.each([
	['hash_index:torrentio', 'Torrentio'],
	['hash_index:rarbg_dump', 'RARBG'],
	['hash_index:somewhere', 'somewhere'],
	['NZBgeek', 'NZBgeek']
])('%s comes from %s', (indexer, label) => expect(sourceLabel(indexer)).toBe(label));
