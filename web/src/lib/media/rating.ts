export const STARS = 5;

export type RatingTone = 'high' | 'mid' | 'low';

/** A glanceable read of a community score, on the 10-point scale whatever the source's scale. */
export function ratingTone(rating: number | null | undefined, scale: number): RatingTone | null {
	if (rating == null) return null;
	const outOf10 = (rating * 10) / scale;
	return outOf10 >= 7 ? 'high' : outOf10 >= 5.5 ? 'mid' : 'low';
}
