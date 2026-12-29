import type { Component } from 'svelte';

export interface RowButton {
	id: string;
	label: string;
	/** In place of the label where the icon says the rest. */
	short?: string;
	/** `record` is the red dot. */
	icon: Component<{ size?: number }> | 'record';
	/** A channel's logo says it better than its name. */
	logo?: string | null;
	onclick: () => void;
	disabled?: boolean;
	/** Opens a menu, which on a phone grows up from this button. */
	menu?: boolean;
}
