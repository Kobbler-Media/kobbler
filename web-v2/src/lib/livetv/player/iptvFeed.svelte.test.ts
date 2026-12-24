import { expect, it, vi } from 'vitest';
import type { PlayRequest } from '#lib/player/request.js';
import { FakeVideo, session } from '#lib/player/testing/fakes.js';

const api = vi.hoisted(() => ({ destroyPlaybackSession: vi.fn(async () => {}) }));
vi.mock('#lib/api/index.js', async (real) => ({ ...(await real<object>()), ...api }));
const { IptvFeed } = await import('./iptvFeed.svelte.js');

it('frees the provider connection as the page closes', () => {
	const page = new EventTarget();
	vi.stubGlobal('window', page);
	const feed = new IptvFeed({ kind: 'iptv', id: 'a', streamId: null } as unknown as PlayRequest);
	const detach = feed.attach(new FakeVideo() as unknown as HTMLVideoElement);
	feed.engine.session = session({ session_id: 's1' });
	page.dispatchEvent(new Event('pagehide'));
	expect(api.destroyPlaybackSession).toHaveBeenCalledExactlyOnceWith('s1');
	detach();
});
