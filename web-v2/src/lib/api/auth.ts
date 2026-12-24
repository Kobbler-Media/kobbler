// Auth · Linked sessions (auth tokens)
// Ported from the old web's src/lib/api/client.ts.

import type { MenuEntry } from '#lib/shell/menu.js';
import { request } from './client.js';
import type { PlaybackReport, SessionSummary } from './types.js';

export async function login(email: string, password: string): Promise<{ token: string }> {
	return request('/api/v1/admin/login', {
		method: 'POST',
		body: JSON.stringify({ email, password })
	});
}

/** An empty order with nothing hidden goes back to the usual menu. */
export async function updateMenu(
	order: string[],
	hidden: string[]
): Promise<{ menu: MenuEntry[] }> {
	return request('/api/v1/admin/me/menu', {
		method: 'PUT',
		body: JSON.stringify({ order, hidden })
	});
}

// Library Stats

export async function getSessions(all = false): Promise<SessionSummary[]> {
	return request(`/api/v1/admin/sessions${all ? '?all=true' : ''}`);
}

export async function getPlaybackReports(limit = 100): Promise<{ items: PlaybackReport[] }> {
	return request(`/api/v1/admin/diagnostics/playback?limit=${limit}`);
}

export async function refreshSession(
	deviceName?: string,
	clientKind?: string
): Promise<{ expires_at: string }> {
	return request('/api/v1/admin/sessions/refresh', {
		method: 'POST',
		body: JSON.stringify({ device_name: deviceName, client_kind: clientKind })
	});
}

export async function revokeSession(sessionId: string): Promise<void> {
	return request(`/api/v1/admin/sessions/${sessionId}`, { method: 'DELETE' });
}

// Ingest Tokens
