import { LAST_SETTINGS_TAB_KEY } from "@/components/settings/lastSettingsTab";
import type { ICommonPrivacyChoices } from "@/i18n/ITranslations";
import { PRIVACY_CHOICES_KEY } from "@/lib/consent/privacyChoices";
import { SELECTED_ID_KEY } from "@/lib/workspace/selectedWorkspace";
import {
	APP_VIEW_STORAGE_KEY,
	BOARD_VIEW_MODE_KEY,
} from "@/utils/jotai/PrivateBoards";

export type StoredItemText = keyof ICommonPrivacyChoices["storage"]["items"];

export interface StoredItem {
	/** As the browser's developer tools show them. */
	names: Array<string>;
	text: StoredItemText;
	provider: "Kunbord";
	/** Only for items stored for another host than this site. */
	host?: string;
}

/*
 * Essential storage, listed under Essential in the privacy dialog. Add an entry
 * here, with its text in both translations, when anything new is stored.
 */

export const ESSENTIAL_LOCAL_STORAGE: Array<StoredItem> = [
	{ names: [SELECTED_ID_KEY], text: "selectedWorkspace", provider: "Kunbord" },
	// These three are only written once the user switches view or settings tab,
	// so a browser that hasn't done so yet doesn't show them.
	{ names: [APP_VIEW_STORAGE_KEY], text: "appView", provider: "Kunbord" },
	{ names: [BOARD_VIEW_MODE_KEY], text: "boardViewMode", provider: "Kunbord" },
	{
		names: [LAST_SETTINGS_TAB_KEY],
		text: "lastSettingsTab",
		provider: "Kunbord",
	},
	// next-themes' default key.
	{ names: ["theme"], text: "theme", provider: "Kunbord" },
	{ names: [PRIVACY_CHOICES_KEY], text: "privacyChoices", provider: "Kunbord" },
];

export const ESSENTIAL_COOKIES: Array<StoredItem> = [
	// The sign-in cookie the API sets (AuthSetup.CookieName): HttpOnly, 14 days, renewed while in use.
	{ names: ["kunbord_session"], text: "session", provider: "Kunbord" },
];
