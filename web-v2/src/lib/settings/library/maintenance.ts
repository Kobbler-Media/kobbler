export const maintenanceResult = {
	cache: (r: { deleted: number }) =>
		r.deleted
			? `Cleared ${r.deleted.toLocaleString('en-US')} saved answer${r.deleted === 1 ? '' : 's'}.`
			: 'The cache was already empty.',
	/** The server phrases this one in developer terms ("Enqueued 12 metadata write jobs"). */
	message: (r: { message: string; count: number }) =>
		r.count
			? `Writing metadata into ${r.count.toLocaleString('en-US')} book${r.count === 1 ? '' : 's'}.`
			: 'No book files to write to.'
};
