import type {
	CastInput,
	CrewInput,
	ProviderCastMember,
	ProviderCrewMember
} from '#lib/api/index.js';
import type { CastMember, CrewMember } from '#lib/api/types.js';
import type { FieldSpec, Values } from './sources.js';

export type EditorTab = 'details' | 'people' | 'art' | 'sources';

export interface DetailField {
	key: string;
	label: string;
	input: 'text' | 'number' | 'date' | 'textarea' | 'chips' | 'titles' | 'select' | 'check';
	wide?: boolean;
	placeholder?: string;
	options?: { value: string; label: string }[];
	required?: boolean;
	maxlength?: number;
}

export interface ArtSlot {
	key: string;
	label: string;
	ratio: string;
	fit?: 'cover' | 'contain';
	current: string | null;
	upload: (f: File) => Promise<void>;
}

/** One provider's record for this title. Ticked matches feed the dropdowns and get linked on save. */
export interface Match {
	provider: string;
	label: string;
	title: string;
	meta: string;
	art: string | null;
	byTitle: boolean;
	values: Values;
	/** Alternatives per art slot, the match's own pick first. */
	images: Record<string, string[]>;
	credits?: { cast: ProviderCastMember[]; crew: ProviderCrewMember[] };
	raw: unknown;
}

export interface Candidate {
	id: string;
	title: string;
	meta: string;
	art: string | null;
}

export interface Found {
	matches: Match[];
	/** Provider labels that could not be reached, and those that found nothing. */
	failed: string[];
	missing: string[];
	asked: number;
}

/** CURRENT keeps the credits, a provider id replaces them with that match's, COMBINE adds every ticked match's. */
export type CreditsChoice = string;

export interface Credits {
	cast: CastMember[] | undefined;
	crew: CrewMember[] | undefined;
	saveCast: (c: CastInput[]) => Promise<void>;
	saveCrew: (c: CrewInput[]) => Promise<void>;
	importFrom: (m: Match, mode: 'replace' | 'combine') => Promise<void>;
}

export interface SaveInput {
	form: Values;
	original: Values;
	linked: Match[];
	/** The matches were on screen, so a ticked one is a choice and not only the default. */
	reviewed: boolean;
}

export interface TitleAdapter {
	/** "movie", "TV show", "book", "audiobook" */
	noun: string;
	title: string;
	sub: string;
	posterRatio: string;
	poster: string | null;
	form: Values;
	fields: DetailField[];
	/** The People tab's fields for books (authors, narrator); video titles use credits instead. */
	peopleFields?: DetailField[];
	credits?: Credits;
	compare: FieldSpec[];
	art: ArtSlot[];
	/** Labels of the sources the title is linked to now. Left out when it has no links of its own. */
	linked?: string[];
	/** No other source knows this title, so there is nothing to fill it from. */
	handOnly?: boolean;
	/** Said above the matches instead of how ticking links them. */
	matchHelp?: string;
	genres: () => Promise<{ name: string; sub: string }[]>;
	find: () => Promise<Found>;
	candidates: (provider: string, q: string) => Promise<Candidate[]>;
	pick: (provider: string, id: string) => Promise<Match>;
	/** Writes the details, art and links; resolves the number of changes made. */
	save: (s: SaveInput) => Promise<void>;
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
