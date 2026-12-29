import { plural, type RootMediaType } from '../detail/labels.js';

export type AddedAction = 'look' | 'ignore';

/** What happens to files that already belong to a title: the server only resets its scan record, never the title's file. */
export function addedWarning(
	what: AddedAction,
	count: number,
	type: RootMediaType,
	autoAdd: boolean
): { title: string; message: string } {
	const files = `${plural(count, 'file')} already in the library`;
	if (what === 'ignore')
		return {
			title: `Ignore ${files}?`,
			message:
				'Nothing is deleted and their titles keep playing them, but they are no longer renamed or given detail files. Putting them back to sort later matches them from scratch.'
		};
	const until = type === 'tv' || type === 'sport' ? ' until they are added to another episode' : '';
	const next = autoAdd
		? 'Sure matches are added again on their own, and the rest go back to To sort.'
		: 'They go back to To sort.';
	return {
		title: `Look again at ${files}?`,
		message: `What they were matched to is forgotten, and the search starts from scratch. ${next} Nothing is deleted, and their titles keep playing them${until}.`
	};
}
