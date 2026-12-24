import { getContext, setContext } from 'svelte';
import { isPhone } from './thumb.js';

/** The size of the player and what that makes it. Shared by everything drawn over the picture. */
export class PlayerLayout {
	width = $state(0);
	height = $state(0);
	touch = $state(false);
	root = $state.raw<HTMLElement | undefined>();

	readonly phone = $derived(this.width > 0 && isPhone(this.width, this.height, this.touch));
	/** Held upright: the buttons get a line of their own. */
	readonly upright = $derived(this.phone && this.height > this.width);
	/** The margin on both sides, wide enough for a phone's rounded corners. */
	readonly side = $derived(
		!this.phone ? 28 : this.upright ? 16 : Math.round(Math.min(44, Math.max(24, this.width * 0.05)))
	);

	/** The button in the row that opens a menu. */
	button(menu: string): HTMLElement | null {
		return this.root?.querySelector<HTMLElement>(`[data-menu="${menu}"]`) ?? null;
	}
}

const KEY = Symbol('player layout');
export const provideLayout = (): PlayerLayout => setContext(KEY, new PlayerLayout());
export const useLayout = (): PlayerLayout => getContext<PlayerLayout>(KEY);
