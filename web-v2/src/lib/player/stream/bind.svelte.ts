import { untrack } from 'svelte';
import { replaceState } from '$app/navigation';
import type { NextEpisodeInfo } from '#lib/api/types.js';
import { route } from '#lib/shell/link.js';
import type { PlayerEngine } from '../engine.svelte.js';
import type { PlayRequest } from '../request.js';
import { Keep } from './keep.svelte.js';
import type { StreamSource } from './source.svelte.js';

const NEXT_PREWARM_AT = 0.7;

interface BindOptions {
	req: PlayRequest;
	canKeep: boolean;
	next: () => NextEpisodeInfo | null;
	fraction: () => number;
}

/**
 * Wires a debrid stream to the player that shows it. Call during component
 * init: the effects live and die with the player.
 */
export function bindStream(
	stream: StreamSource,
	engine: PlayerEngine,
	o: BindOptions
): Keep | null {
	const keep = o.canKeep ? new Keep() : null;
	const abandoned = new Set<string>();
	let warmed = false;

	$effect(() => {
		const sid = engine.session?.session_id;
		if (sid && engine.playing) untrack(() => stream.started(sid));
	});

	// A stream that errors before its first frame is a bad release, not a hiccup: move on.
	$effect(() => {
		const sid = engine.session?.session_id;
		if (!sid || !engine.error || engine.phase !== 'ready' || abandoned.has(sid)) return;
		abandoned.add(sid);
		untrack(
			() =>
				void stream.abandon(sid).then((dropped) => {
					if (dropped) void engine.retry();
				})
		);
	});

	// The first resolve of a Discover title added it to the library: point the URL there.
	$effect(() => {
		const id = stream.mediaId;
		if (!id || !o.req.debrid?.discover) return;
		untrack(() =>
			replaceState(route('/play/[kind]/[id]', { kind: o.req.kind, id }, { debrid: 1 }), {})
		);
	});

	$effect(() => {
		const n = o.next();
		if (warmed || !n || n.file_id || o.fraction() < NEXT_PREWARM_AT) return;
		warmed = true;
		untrack(() => stream.prewarmNext(n.episode_id));
	});

	$effect(() => {
		const sid = stream.sessionId;
		if (sid && keep) untrack(() => void keep.follow(sid));
	});

	$effect(() => () => {
		stream.dispose();
		keep?.dispose();
	});

	return keep;
}
