import { describe, expect, it } from 'vitest';
import { maintenanceResult } from './maintenance.js';

describe('maintenanceResult', () => {
	it.each([
		[maintenanceResult.cache({ deleted: 0 }), 'The cache was already empty.'],
		[maintenanceResult.cache({ deleted: 1 }), 'Cleared 1 saved answer.'],
		[maintenanceResult.cache({ deleted: 1500 }), 'Cleared 1,500 saved answers.'],
		[maintenanceResult.job('Started.', { job_id: 'abc' }, false), 'Started.'],
		[maintenanceResult.job('Started.', { job_id: 'abc' }, true), 'Started. Job abc'],
		[maintenanceResult.message({ message: 'x', count: 0 }), 'No book files to write to.'],
		[maintenanceResult.message({ message: 'x', count: 1 }), 'Writing metadata into 1 book.'],
		[maintenanceResult.message({ message: 'x', count: 12 }), 'Writing metadata into 12 books.']
	])('%s', (got, want) => expect(got).toBe(want));
});
