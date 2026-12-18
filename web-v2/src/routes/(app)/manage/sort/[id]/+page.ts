import { error } from '@sveltejs/kit';
import { listMediaRoots } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';

// The folder comes from the list: contributors may sort a folder but not read its setup.
export async function load({ params }) {
	await gate('manage');
	const root = (await must(listMediaRoots())).find((r) => r.id === params.id);
	if (!root) error(404, 'No such media folder.');
	return { root };
}
