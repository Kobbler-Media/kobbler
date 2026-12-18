import { describe, expect, it } from 'vitest';
import { looksLikeBackup, restoreLine } from './backup.js';

describe('backup', () => {
	it('reads the restore result', () => {
		expect(
			restoreLine({
				success: true,
				message: 'Restore completed successfully',
				stats: { tables_restored: 40, books_restored: 12, files_restored: 30 }
			})
		).toBe('Restore completed successfully. 40 tables, 12 books and 30 files restored.');
	});

	it.each([
		['kobbler-backup-20261217-101500.tar.gz', true],
		['old.TGZ', true],
		['backup.zip', false],
		['notes.txt', false]
	])('%s looks like a backup: %s', (n, ok) => expect(looksLikeBackup(n)).toBe(ok));
});
