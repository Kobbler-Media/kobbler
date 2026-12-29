/** How a stream's quality reads: "hd" is HD, "720p" stays, and nothing when nobody knows. */
export function streamQuality(quality: string | null | undefined): string {
	const q = quality?.trim().toLowerCase();
	if (!q || q === 'unknown') return '';
	return /^\d+[pi]$/.test(q) ? q : q.toUpperCase();
}
