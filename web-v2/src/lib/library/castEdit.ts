import type { CastInput, CrewInput } from '#lib/api/index.js';
import type { CastMember, CrewMember } from '#lib/api/types.js';

export interface PersonRef {
	person_id: string;
	name: string;
	image: string | null;
}
export interface CastRow extends PersonRef {
	character: string;
}
export interface CrewRow extends PersonRef {
	department: string;
	job: string;
}

export const DEPARTMENTS = [
	'Directing',
	'Writing',
	'Production',
	'Camera',
	'Editing',
	'Sound',
	'Art',
	'Costume & Make-Up',
	'Visual Effects',
	'Lighting',
	'Crew'
];

export function castRows(cast: CastMember[] | undefined): CastRow[] {
	return [...(cast ?? [])]
		.sort((a, b) => (a.cast_order ?? Infinity) - (b.cast_order ?? Infinity))
		.map((c) => ({
			person_id: c.person_id,
			name: c.person_name,
			image: c.person_image_url,
			character: c.character_name ?? ''
		}));
}

export function crewRows(crew: CrewMember[] | undefined): CrewRow[] {
	return (crew ?? []).map((c) => ({
		person_id: c.person_id,
		name: c.person_name,
		image: null,
		department: c.department,
		job: c.job
	}));
}

/** Billing follows row order. The API keys cast by person, so a second row for one person is dropped. */
export function castInput(rows: CastRow[]): CastInput[] {
	const seen = new Set<string>();
	return rows
		.filter((r) => !seen.has(r.person_id) && seen.add(r.person_id))
		.map((r, i) => ({
			person_id: r.person_id,
			character_name: r.character.trim() || null,
			cast_order: i
		}));
}

export function crewInput(rows: CrewRow[]): CrewInput[] {
	const seen = new Set<string>();
	const out: CrewInput[] = [];
	for (const r of rows) {
		const job = r.job.trim();
		const key = `${r.person_id}|${r.department}|${job}`;
		if (!job || seen.has(key)) continue;
		seen.add(key);
		out.push({ person_id: r.person_id, department: r.department, job });
	}
	return out;
}

export function moveRow<T>(rows: T[], i: number, by: number): T[] {
	const j = i + by;
	if (j < 0 || j >= rows.length) return rows;
	const out = [...rows];
	[out[i], out[j]] = [out[j], out[i]];
	return out;
}
