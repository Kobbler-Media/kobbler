import type { BookCast, BookCastCharacter, BookCastRender, BookCastVoice } from '#lib/api/types.js';

export function voice(over: Partial<BookCastVoice> = {}): BookCastVoice {
	return {
		character_id: '',
		from_chapter: 0,
		preset_id: 'p',
		design_preset_id: 'p',
		approved_at: null,
		preset_name: null,
		has_clip: false,
		description: null,
		...over
	};
}

export function character(name: string, over: Partial<BookCastCharacter> = {}): BookCastCharacter {
	return {
		id: name,
		name,
		aliases: [],
		names: [],
		bible: {},
		line_count: 10,
		pooled: false,
		generic: false,
		narrator: false,
		samples: [],
		first_chapter: 0,
		voices: [voice({ character_id: name, preset_id: name, design_preset_id: name })],
		...over
	};
}

export function render(over: Partial<BookCastRender> = {}): BookCastRender {
	return {
		chapters: { total: 10, done: 0, stale: 0, missing: 10 },
		stale: [],
		unapproved: [],
		audiobook: null,
		eta_seconds: null,
		...over
	};
}

export function cast(over: Partial<BookCast> = {}): BookCast {
	return {
		state: 'casting',
		error: null,
		updated_at: null,
		chapters: { total: 10, done: 10 },
		lines: 100,
		unresolved: 0,
		characters: [],
		unattached: [],
		presets: [],
		render: render(),
		eta: { analysis_seconds: null },
		approving: null,
		answered: 0,
		...over
	};
}
