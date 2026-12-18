import { getSessions } from '#lib/api/auth.js';
import { getIngestTokens } from '#lib/api/ops.js';
import { getUsers } from '#lib/api/users.js';
import { must } from '#lib/api/load.js';

export async function load({ parent }) {
	await parent();
	const [users, sessions, tokens] = await Promise.all([
		must(getUsers()),
		must(getSessions(true)),
		must(getIngestTokens())
	]);
	return { users, sessions, tokens };
}
