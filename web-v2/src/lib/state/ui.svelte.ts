import type { Scope } from '#lib/shell/palette/scopes.js';

export type PanelName = 'notifications' | 'jobs';

/** What is open over the page: search, or one of the top bar's panels. */
class Ui {
	paletteOpen = $state(false);
	paletteScope = $state<Scope>('all');
	paletteQuery = $state('');
	panel = $state<PanelName | null>(null);

	openPalette(scope: Scope = 'all', query = '') {
		this.panel = null;
		this.paletteScope = scope;
		this.paletteQuery = query;
		this.paletteOpen = true;
	}

	closePalette() {
		this.paletteOpen = false;
	}

	togglePanel(name: PanelName) {
		this.panel = this.panel === name ? null : name;
	}

	closePanel() {
		this.panel = null;
	}
}

export const ui = new Ui();
