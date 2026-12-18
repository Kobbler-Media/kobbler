export type StartOptions = { fresh?: boolean; rerun?: 'chapters' | 'bible' };

export interface AnalysisOption {
	label: string;
	title: string;
	message: string;
	confirmLabel: string;
	options: StartOptions;
	danger: boolean;
}

const KEPT =
	'Approved voices, edited descriptions, voice changes, merges, aliases, bible edits and hand-corrected lines are kept for every character it finds again.';

const RERUN_BIBLE: AnalysisOption = {
	label: 'Rerun the cast pass',
	title: 'Rerun the cast pass?',
	message: `It runs on the attribution as it stands. ${KEPT}`,
	confirmLabel: 'Rerun the cast pass',
	options: { rerun: 'bible' },
	danger: false
};

const RERUN_CHAPTERS: AnalysisOption = {
	label: 'Rerun the whole analysis',
	title: 'Run the whole analysis again?',
	message: `It takes as long as the first time. ${KEPT}`,
	confirmLabel: 'Rerun the analysis',
	options: { rerun: 'chapters' },
	danger: false
};

const START_OVER: AnalysisOption = {
	label: 'Start over from scratch',
	title: 'Redo everything?',
	message:
		'This throws away every approved voice and its clone, every edit to the cast, its voices and its lines, and every rendered chapter, then analyses the book again from nothing. The audiobook already imported stays in the library until a new render replaces it.',
	confirmLabel: 'Start over',
	options: { fresh: true },
	danger: true
};

/** What the page menu offers: nothing while rendering, only starting over while analysing. */
export function analysisOptions(state: {
	analysing: boolean;
	rendering: boolean;
}): AnalysisOption[] {
	if (state.rendering) return [];
	return state.analysing ? [START_OVER] : [RERUN_BIBLE, RERUN_CHAPTERS, START_OVER];
}
