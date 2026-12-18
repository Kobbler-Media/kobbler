/** Client-side checks that mirror the server's, so the form can say what is
 *  wrong before a round trip; the server's own message still wins. */
export function passwordProblem(current: string, next: string, confirm: string): string | null {
	if (!current) return 'Enter your current password.';
	if (next.length < 8) return 'The new password needs at least 8 characters.';
	if (next !== confirm) return "The new passwords don't match.";
	return null;
}

export function pinProblem(pin: string, confirm: string): string | null {
	const p = pin.trim();
	if (p.length < 3) return 'The PIN needs at least 3 characters.';
	if (p.length > 32) return 'The PIN can be at most 32 characters.';
	if (/\s/.test(p)) return "The PIN can't contain spaces.";
	if (p !== confirm.trim()) return "The PINs don't match.";
	return null;
}

/** The centred square of an image, which the server stores as the avatar. */
export function squareCrop(
	width: number,
	height: number
): { sx: number; sy: number; size: number } {
	const size = Math.min(width, height);
	return { sx: Math.floor((width - size) / 2), sy: Math.floor((height - size) / 2), size };
}

export function pairingProblem(code: string): string | null {
	const c = code.trim();
	if (c.length < 4 || c.length > 32 || !/^[a-z0-9]+$/i.test(c))
		return 'The code is 4 to 32 letters and digits.';
	return null;
}
