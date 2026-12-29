/** What is typed in the settings search. Shared by the menu's box, the phone's and the results. */
class SettingsQuery {
	text = $state('');
	get active() {
		return this.text.trim().length > 0;
	}
}

export const settingsQuery = new SettingsQuery();
