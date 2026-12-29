import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import type {
	LivetvBufferState,
	LivetvGuideEntry,
	LivetvRecording,
	LivetvSession
} from '#lib/api/types.js';
import { TunerSession, type TunerDeps } from './tunerSession.svelte.js';

const T0 = Date.parse('2026-12-17T10:00:00Z');
const entry = (id: string, endOffsetS: number) =>
	({
		id,
		end_time: new Date(T0 + endOffsetS * 1000).toISOString(),
		duration_seconds: 1800
	}) as LivetvGuideEntry;
const session = (channel: string, now: LivetvGuideEntry | null = null) =>
	({
		session_id: 's1',
		channel_id: channel,
		now,
		next: null,
		buffer_start_time: new Date(T0).toISOString()
	}) as LivetvSession;
const buffer = (patch: Partial<LivetvBufferState> = {}) =>
	({ live_edge_seconds: 30, preempted: false, tune_error: null, ...patch }) as LivetvBufferState;

const taken = () => new ApiError(409, 'All tuners are in use', undefined, undefined, 'tuners_busy');

function setup(patch: Partial<TunerDeps> = {}) {
	let clock = T0;
	const d = {
		create: vi.fn(async (id: string) => session(id)),
		switchTo: vi.fn(async (_sid: string, id: string) => session(id)),
		destroy: vi.fn(async () => {}),
		heartbeat: vi.fn(async () => ({ ok: true })),
		buffer: vi.fn(async () => buffer()),
		record: vi.fn(
			async () => ({ id: 'r1', title: 'News', status: 'recording' }) as LivetvRecording
		),
		stop: vi.fn(async () => ({ id: 'r1' }) as LivetvRecording),
		watchEvent: vi.fn(async () => {}),
		now: () => clock,
		...patch
	};
	return { d, t: new TunerSession(d), advance: (s: number) => (clock += s * 1000) };
}

describe('TunerSession', () => {
	it('tunes and keeps the lease alive with the playhead', async () => {
		const { d, t } = setup();
		await t.open('c1');
		await t.beat(42.4);
		expect(t.session?.channel_id).toBe('c1');
		expect(d.heartbeat).toHaveBeenCalledWith('s1', { position_seconds: 42, source: 'web' });
	});

	it('says why when no tuner is free', async () => {
		const { t } = setup({
			create: async () => Promise.reject(taken())
		});
		expect(await t.open('c1')).toBeNull();
		expect(t.error).toBe('All tuners are in use');
	});

	it.each([
		['tuning', async (t: TunerSession) => void (await t.open('c1'))],
		[
			'changing channel',
			async (t: TunerSession) => {
				t.session = session('c0');
				await t.switchTo('c1').catch(() => {});
			}
		]
	])('knows every tuner is taken when %s', async (_n, act) => {
		const refuse = async () => Promise.reject(taken());
		const { t } = setup({ create: refuse, switchTo: refuse });
		await act(t);
		expect(t.busy).toBe(true);
	});

	it('stops the recording made here and keeps the channel', async () => {
		const { d, t } = setup();
		await t.open('c1');
		await t.record();
		await t.stopRecording();
		expect(d.stop).toHaveBeenCalledExactlyOnceWith('r1');
		expect([t.recording, t.session?.channel_id]).toEqual([null, 'c1']);
	});

	it.each([
		['stopping it', (t: TunerSession) => t.stopRecording(), 1],
		['it ending by itself', (t: TunerSession) => t.recordingChanged('r9', 'completed'), 0]
	])('knows of a recording started elsewhere until %s', async (_n, end, stops) => {
		const { d, t } = setup({ buffer: async () => buffer({ recording_id: 'r9' }) });
		await t.open('c1');
		await t.poll();
		expect(t.recordingId).toBe('r9');
		await end(t);
		expect(t.recordingId).toBeNull();
		expect(d.stop).toHaveBeenCalledTimes(stops);
	});

	it('gives the tuner back if the player closed while tuning', async () => {
		let resolve!: (s: LivetvSession) => void;
		const { d, t } = setup({ create: () => new Promise((r) => (resolve = r)) });
		const opening = t.open('c1');
		t.close();
		resolve(session('c1'));
		await opening;
		expect(d.destroy).toHaveBeenCalledWith('s1');
	});

	it('switches channel on the same session and logs the watch on the old one', async () => {
		const { d, t, advance } = setup();
		await t.open('c1');
		t.played(60);
		advance(60);
		await t.switchTo('c2');
		expect(d.switchTo).toHaveBeenCalledWith('s1', 'c2');
		expect(t.session?.channel_id).toBe('c2');
		expect(d.watchEvent).toHaveBeenCalledWith(
			expect.objectContaining({ channel_id: 'c1', watched_secs: 60, source: 'live' })
		);
	});

	it('does nothing when asked for the channel already playing', async () => {
		const { d, t } = setup();
		await t.open('c1');
		expect(await t.switchTo('c1')).toBeNull();
		expect(d.switchTo).not.toHaveBeenCalled();
	});

	it('does not log channel surfing', async () => {
		const { d, t } = setup();
		await t.open('c1');
		t.played(3);
		t.close();
		expect(d.watchEvent).not.toHaveBeenCalled();
		expect(d.destroy).toHaveBeenCalledWith('s1');
	});

	it('records the programme on now, or open-ended once it is over', async () => {
		const { d, t } = setup({ create: async (id) => session(id, entry('g1', 600)) });
		await t.open('c1');
		await t.record();
		expect(d.record).toHaveBeenLastCalledWith('s1', { mode: 'programme', guide_id: 'g1' });
		expect(t.recording?.id).toBe('r1');

		const stale = setup({ create: async (id) => session(id, entry('g0', -60)) });
		await stale.t.open('c1');
		await stale.t.record();
		expect(stale.d.record).toHaveBeenLastCalledWith('s1', { mode: 'open_ended' });
	});

	it('rolls the programme over from the lineup', async () => {
		const { t } = setup({ create: async (id) => session(id, entry('g1', 600)) });
		await t.open('c1');
		t.setGuide(entry('g2', 2400), null);
		expect(t.session?.now?.id).toBe('g2');
	});

	it('surfaces a dead tune from the buffer or a 502 heartbeat', async () => {
		const a = setup({ buffer: async () => buffer({ tune_error: 'No signal on this channel' }) });
		await a.t.open('c1');
		await a.t.poll();
		expect(a.t.error).toBe('No signal on this channel');

		const b = setup({
			heartbeat: async () => Promise.reject(new ApiError(502, 'Tuner dropped the stream'))
		});
		await b.t.open('c1');
		await b.t.beat(1);
		expect(b.t.error).toBe('Tuner dropped the stream');

		const c = setup({ heartbeat: async () => Promise.reject(new ApiError(500, 'blip')) });
		await c.t.open('c1');
		await c.t.beat(1);
		expect(c.t.error).toBeNull();
	});

	it.each<[string, Partial<TunerDeps>]>([
		['the heartbeat', { heartbeat: async () => Promise.reject(taken()) }],
		[
			'the buffer',
			{
				buffer: async () =>
					buffer({ tune_error: 'All tuners are in use', tune_error_code: 'tuners_busy' })
			}
		],
		['a buffer whose tune gave up', { buffer: async () => Promise.reject(taken()) }]
	])('hears from %s that every tuner is taken', async (_n, patch) => {
		const { t } = setup(patch);
		await t.open('c1');
		await t.beat(1);
		await t.poll();
		expect([t.error, t.busy]).toEqual(['All tuners are in use', true]);
	});

	it('retunes on a new lease after a failure', async () => {
		const { d, t } = setup();
		await t.open('c1');
		t.error = 'The tuner stopped';
		await t.retune();
		expect(d.destroy).toHaveBeenCalledWith('s1');
		expect(d.create).toHaveBeenLastCalledWith('c1');
		expect(t.error).toBeNull();
	});

	it('knows when a recording took the tuner', async () => {
		const { t } = setup({ buffer: async () => buffer({ preempted: true }) });
		await t.open('c1');
		await t.poll();
		expect(t.preempted).toBe(true);
	});
});
