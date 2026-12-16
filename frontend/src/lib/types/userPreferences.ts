import type { Locale } from "@/i18n/ITranslations";

export enum AppTheme {
	System = 0,
	Light = 1,
	Dark = 2,
}

/** Account-level display preferences. One set per user, for every workspace. */
export interface UserPreferences {
	locale: Locale;
	theme: AppTheme;
	animationsEnabled: boolean;
	showItemCount: boolean;
	showBoardDescriptions: boolean;
	stripedBoards: boolean;
	enableBoardTableView: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
	locale: "en",
	theme: AppTheme.System,
	animationsEnabled: true,
	showItemCount: true,
	showBoardDescriptions: true,
	stripedBoards: true,
	enableBoardTableView: false,
};
