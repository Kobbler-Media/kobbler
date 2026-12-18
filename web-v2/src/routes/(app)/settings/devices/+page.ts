import { getAdminDevices } from '#lib/api/kobo.js';
import { getSystemConfig } from '#lib/api/settings.js';
import { getUsers } from '#lib/api/users.js';
import { must } from '#lib/api/load.js';
import { listDeviceBooks } from '#lib/api/settings.js';

export async function load({ parent }) {
	await parent();
	const [config, devices, users] = await Promise.all([
		must(getSystemConfig()),
		must(getAdminDevices()),
		must(getUsers())
	]);
	// The count is a nice-to-have on each row; a failed lookup leaves it blank.
	const counts = Object.fromEntries(
		await Promise.all(
			devices.map(
				async (d) =>
					[
						d.id,
						await listDeviceBooks(d.id).then(
							(b) => b.length,
							() => null
						)
					] as const
			)
		)
	);
	return { config, devices, users, counts };
}
