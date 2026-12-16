/**
 * The settings tab to reopen, remembered per browser until sign-out.
 * Kept apart from settingsNavConfig, which imports every settings tab, so the
 * sign-out cleanup in the root can clear it without loading them.
 */
export const LAST_SETTINGS_TAB_KEY = "lastSettingsTab";

export function clearLastSettingsTab() {
	try {
		localStorage.removeItem(LAST_SETTINGS_TAB_KEY);
	} catch {
		// Storage blocked: there is nothing stored to clear.
	}
}
