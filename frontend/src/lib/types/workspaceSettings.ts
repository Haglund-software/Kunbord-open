/** Controls how many columns the board view renders.
 * Auto = responsive (fills available width), Two/Three/Four = fixed column count.
 */
export enum BoardColumnLayout {
	Auto = 0,
	Two = 1,
	Three = 2,
	Four = 3,
}

export enum CardDensity {
	Compact = 0,
	Default = 1,
	Comfortable = 2,
}

export interface WorkspacePreferences {
	columnLayout: BoardColumnLayout;
	cardDensity: CardDensity;
	wrapColumns: boolean;
	/** AI suggestions for item names, descriptions and categories. Only the owner can change it. */
	isAiTextSuggestionsEnabled: boolean;
	/** AI item drafts leave out the other board names. Named so false is the default (see the backend model). */
	aiContextExcludeBoards: boolean;
	/** AI item drafts leave out the category names. */
	aiContextExcludeCategories: boolean;
	/** AI item drafts see the newest item names on the board. */
	aiContextIncludeRecentItems: boolean;
}

export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = {
	columnLayout: BoardColumnLayout.Auto,
	cardDensity: CardDensity.Default,
	wrapColumns: true,
	isAiTextSuggestionsEnabled: false,
	aiContextExcludeBoards: false,
	aiContextExcludeCategories: false,
	aiContextIncludeRecentItems: false,
};

/** Days the activity log is kept. 0 = logging off. */
export const LOG_RETENTION_OPTIONS = [0, 3, 7, 14, 30] as const;
export type LogRetentionDays = (typeof LOG_RETENTION_OPTIONS)[number];

export interface WorkspaceSettings {
	id: string | undefined;
	completedOnboarding: boolean;
	preferences: WorkspacePreferences;
	logRetentionDays: LogRetentionDays;
}
