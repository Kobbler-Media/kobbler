import { formatCalendarDate, formatSize } from '#lib/utils/format.js';

/** Mirrors StorageSort in crates/db/src/repositories/storage_usage.rs. */
export const STORAGE_SORTS = [
  { value: 'size_desc', label: 'Largest' },
  { value: 'size_asc', label: 'Smallest' },
  { value: 'file_date_asc', label: 'Oldest Files' },
  { value: 'file_date_desc', label: 'Newest Files' },
  { value: 'watched_asc', label: 'Least Recently Watched' },
  { value: 'watched_desc', label: 'Recently Watched' }
] as const;

type StorageSortKey = (typeof STORAGE_SORTS)[number]['value'];

/** One order, or several stacked with commas. */
export type StorageSortValue = StorageSortKey | `${StorageSortKey},${string}`;

export interface StorageUsage {
  /** Absent when the title has no files. */
  size_bytes?: number;
  /** When the newest file was last modified. */
  file_date?: string;
  /** By anyone, for those who can delete; otherwise by the viewer. */
  last_watched?: string;
}

const columnOf = (key: string) => key.replace(/_(asc|desc)$/, '');

export function isStorageSort(sort: string | null | undefined): sort is StorageSortValue {
  if (!sort) return false;
  const keys = sort.split(',');
  return (
    keys.every((key) => STORAGE_SORTS.some((s) => s.value === key)) &&
    new Set(keys.map(columnOf)).size === keys.length
  );
}

/** The orders that can still be stacked below this one. */
export function nextSortOptions(sort: string) {
  const used = sort.split(',').map(columnOf);
  return STORAGE_SORTS.filter((s) => !used.includes(columnOf(s.value)));
}

/** Changes one level of a stack. An empty key cuts the stack there. */
export function withSortAt(sort: string, level: number, key: string): string {
  const keys = sort.split(',');
  const above = keys.slice(0, level);
  if (!key) return above.join(',');
  if (!isStorageSort(key)) return key;
  const below = keys
    .slice(level + 1)
    .filter((k) => isStorageSort(k) && columnOf(k) !== columnOf(key));
  return [...above, key, ...below].join(',');
}

export function storageLabel(usage: StorageUsage): string {
  if (usage.size_bytes == null) return 'No files';
  const size = formatSize(usage.size_bytes, '0 B');
  const date = formatCalendarDate(usage.file_date, 'short');
  return date ? `${size} · ${date}` : size;
}

export function watchedLabel(usage: StorageUsage, verb: 'watched' | 'read'): string | null {
  if (usage.size_bytes == null) return null;
  const date = formatCalendarDate(usage.last_watched, 'short');
  return date ? `Last ${verb} ${date}` : `Never ${verb}`;
}

export function totalBytes(titles: StorageUsage[]): number {
  return titles.reduce((sum, t) => sum + (t.size_bytes ?? 0), 0);
}
