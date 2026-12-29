export interface Tile {
	key: string;
	href: string;
	title: string;
	/** One line inside the art, under the title. */
	meta?: string;
	poster?: string | null;
	backdrop?: string | null;
	logo?: string | null;
	/** 0–100 */
	progress?: number | null;
	status?: 'library' | 'wanted';
	/** Small corner tag, e.g. "Yesterday". */
	tag?: string;
	/** Community score out of 10, shown in the corner. */
	score?: number;
	/** Extra fields the spotlight hero shows for this tile. */
	spot?: Spot;
}

export interface Spot {
	eyebrow?: string;
	overview?: string | null;
	facts?: string;
	action?: { label: string; href: string; icon?: 'play' | 'trailer' | 'read' | 'listen' };
	/** Beside an action that plays, the way to the title's page. */
	details?: { label: string; href: string };
	progressLabel?: string;
}
