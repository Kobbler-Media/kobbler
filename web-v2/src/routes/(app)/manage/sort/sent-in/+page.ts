import { gate } from '#lib/manage/gate.js';

export async function load() {
	await gate('manage');
}
