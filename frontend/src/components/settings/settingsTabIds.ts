export const SETTINGS_TAB_IDS = [
	"profile",
	"account",
	"workspace",
	"preferences",
	"manage-boards",
	"ai-usage",
	"workspace-ai-usage",
	"members",
	"activity-log",
	"categories",
	"users",
] as const;

export type SettingsTabId = (typeof SETTINGS_TAB_IDS)[number];
