import { afterEach, describe, expect, it, vi } from 'vitest';
import { assignIptvUnmatched, createChannelFromUnmatched, dismissIptvUnmatched } from './iptv.js';

afterEach(() => vi.unstubAllGlobals());

function stub(body: unknown = null, status = 204) {
	const f = vi.fn(
		async () =>
			new Response(body === null ? null : JSON.stringify(body), {
				status,
				headers: { 'content-type': 'application/json' }
			})
	);
	vi.stubGlobal('fetch', f);
	return f;
}

describe('unmatched IPTV streams', () => {
	it('dismiss uses the dismiss route, not the delete one', async () => {
		const f = stub();
		await dismissIptvUnmatched('u1');
		expect(f).toHaveBeenCalledWith(
			'/api/v1/admin/iptv/unmatched/u1/dismiss',
			expect.objectContaining({ method: 'POST' })
		);
	});

	it('create-channel sends a JSON body, which the handler requires', async () => {
		const f = stub({ channel_id: 'c9', source_id: 's9' }, 201);
		expect(await createChannelFromUnmatched('u1')).toEqual({ channel_id: 'c9', source_id: 's9' });
		expect(f).toHaveBeenCalledWith(
			'/api/v1/admin/iptv/unmatched/u1/create-channel',
			expect.objectContaining({ method: 'POST', body: '{}' })
		);
	});

	it('assign sends the channel', async () => {
		const f = stub({ source_id: 's9' }, 201);
		await assignIptvUnmatched('u1', 'c2');
		expect(f).toHaveBeenCalledWith(
			'/api/v1/admin/iptv/unmatched/u1/assign',
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ channel_id: 'c2' }) })
		);
	});
});
