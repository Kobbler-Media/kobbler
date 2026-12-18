import { describe, expect, it } from 'vitest';
import { refreshesLivetv } from './refresh.js';

describe('refreshesLivetv', () => {
	it.each([
		[{ job_type: 'livetv_scan', status: 'completed' }, true],
		[{ job_type: 'livetv_guide_sync', status: 'failed' }, true],
		[{ job_type: 'iptv_sync', status: 'completed' }, true],
		[{ job_type: 'iptv_sync', status: 'running' }, false],
		[{ job_type: 'livetv_scan', status: 'pending' }, false],
		[{ job_type: 'scan', status: 'completed' }, false],
		[null, false]
	])('%j', (e, want) => expect(refreshesLivetv(e)).toBe(want));
});
