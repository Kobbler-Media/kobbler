import { describe, expect, it } from 'vitest';
import { castPayload, qualify } from './payload.js';

const caps = { video_codecs: ['h264'], audio_codecs: ['aac'], containers: ['mp4'] };
const base = {
	baseUrl: 'http://kob.lan',
	token: 't1',
	startOffset: 120,
	fallbackDuration: 600,
	mediaId: 'e1',
	mediaType: 'episode' as const,
	capabilities: caps,
	title: 'Cape Fear',
	subtitle: 'S1 · E2',
	poster: '/api/v1/admin/tv/shows/1/poster'
};

describe('castPayload', () => {
	it('qualifies every URL and keeps the transcode offset for HLS', () => {
		const p = castPayload({
			...base,
			session: {
				session_id: 's1',
				method: 'remux',
				playlist_url: '/api/v1/admin/playback/sessions/s1/master.m3u8',
				direct_url: null,
				duration_seconds: 0,
				subtitles: [
					{
						track_id: 'a',
						stream_index: 3,
						codec: 'subrip',
						language: 'eng',
						language_name: 'English',
						title: null,
						url: '/subs/a.vtt',
						format: 'vtt',
						is_default: false,
						is_forced: false,
						is_hearing_impaired: false,
						requires_transcode: false
					}
				],
				audio_tracks: []
			}
		});
		expect(p.playlistUrl).toBe('http://kob.lan/api/v1/admin/playback/sessions/s1/master.m3u8');
		expect(p.method).toBe('hls');
		expect(p.duration).toBe(600);
		expect(p.startOffset).toBe(120);
		expect(p.subtitles[0].url).toBe('http://kob.lan/subs/a.vtt');
		expect(p.metadata.posterUrl).toBe('http://kob.lan/api/v1/admin/tv/shows/1/poster');
	});

	it('direct play has no offset', () => {
		const p = castPayload({
			...base,
			session: {
				session_id: 's1',
				method: 'direct_play',
				playlist_url: null,
				direct_url: '/d',
				duration_seconds: 900,
				subtitles: [],
				audio_tracks: []
			}
		});
		expect(p.method).toBe('direct_play');
		expect(p.startOffset).toBe(0);
		expect(p.directUrl).toBe('http://kob.lan/d');
	});

	it('leaves absolute URLs alone', () => {
		expect(qualify('http://a', 'https://img/x.jpg')).toBe('https://img/x.jpg');
		expect(qualify('http://a', null)).toBeNull();
	});
});
