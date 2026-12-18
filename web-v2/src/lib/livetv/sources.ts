import { auth } from '#lib/state/auth.svelte.js';

/** Tuner Live TV is contributor-only on the server, so other profiles never ask for it. */
export function canUseTuners(role: string | undefined): boolean {
	return role === 'admin' || role === 'contributor';
}

export async function forTunerProfiles<T>(
	run: () => Promise<T>,
	empty: T,
	role: () => Promise<string | undefined> = () => auth.role()
): Promise<T> {
	return canUseTuners(await role()) ? run() : empty;
}
