import type { RestoreResult } from '#lib/api/ops.js';

export const RESTORE_WORD = 'restore';

export function restoreLine(r: RestoreResult): string {
	const s = r.stats;
	return `${r.message}. ${s.tables_restored} tables, ${s.books_restored} books and ${s.files_restored} files restored.`;
}

/** Backups are written as kobbler-backup-<stamp>.tar.gz. */
export function looksLikeBackup(name: string): boolean {
	return /\.(tar\.gz|tgz)$/i.test(name);
}
