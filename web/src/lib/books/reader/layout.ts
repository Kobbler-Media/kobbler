/** Whether a section's viewport meta declares a fixed page size: a numeric
 *  width AND height, which is what fixed-layout documents state and
 *  reflowable ones (width=device-width) don't. Producers ship page-image books
 *  without rendition:layout, and foliate then reflows them into a column. */
export function isFixedViewport(content: string | null | undefined): boolean {
	if (!content) return false;
	const dims: Record<string, string> = {};
	for (const pair of content
		.replace(/\s*=\s*/g, '=')
		.split(/[,;\s]+/)
		.filter(Boolean)) {
		const [k, v] = pair.split('=').map((x) => x.trim());
		if (k && v !== undefined) dims[k.toLowerCase()] = v;
	}
	return Number(dims.width) > 0 && Number(dims.height) > 0;
}
