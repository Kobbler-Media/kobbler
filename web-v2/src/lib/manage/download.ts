export function downloadJson(filename: string, json: string): void {
	const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.append(a);
	a.click();
	a.remove();
	// Revoking in the same tick can cancel the download in Safari.
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
