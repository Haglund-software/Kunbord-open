type Id = string | null | undefined;

/**
 * Every TanStack Query key in the app, in one place, so a write and the query
 * it should refresh cannot drift apart. Keys ending in `All` are prefixes:
 * invalidating one refreshes every query under it.
 */
export const queryKeys = {
	userWorkspaces: ["userWorkspaces"] as const,
	/** How many items each of the user's workspaces has. */
	workspaceItemCounts: ["workspaceItemCounts"] as const,
	workspaceSettings: (workspaceId: Id) =>
		["workspaceSettings", workspaceId] as const,
	/** The signed-in user's own settings for the workspace. */
	userWorkspaceSettings: (workspaceId: Id) =>
		["userWorkspaceSettings", workspaceId] as const,
	/** Prefix of the two below: everything the board view shows. */
	boardsAll: (workspaceId: Id) => ["boards", workspaceId] as const,
	/** The boards in order, without the items. */
	boardNames: (workspaceId: Id) => ["boards", workspaceId, "names"] as const,
	/** Prefix of every board's items. */
	boardItemsAll: (workspaceId: Id) => ["boards", workspaceId, "items"] as const,
	boardItems: (workspaceId: Id, boardId: string) =>
		["boards", workspaceId, "items", boardId] as const,
	/** Boards with item counts, without the items. */
	boardSummaries: (workspaceId: Id) => ["boardSummaries", workspaceId] as const,
	categories: (workspaceId: Id) => ["categories", workspaceId] as const,
	archivedItems: (workspaceId: Id) => ["archivedItems", workspaceId] as const,

	workspaceAccessAll: ["workspaceAccess"] as const,
	workspaceAccess: (workspaceId: Id) =>
		["workspaceAccess", workspaceId] as const,
	workspaceInvites: (workspaceId: Id) =>
		["workspaceInvites", workspaceId] as const,
	workspaceLogs: (workspaceId: Id) => ["workspaceLogs", workspaceId] as const,
	/** The signed-in user's email setting in every shared workspace. */
	emailNotifications: ["emailNotifications"] as const,

	/** The browser's sign-in state; see lib/auth/session. */
	session: ["session"] as const,
	authConfig: ["authConfig"] as const,
	/** Using an email link once, so showing the page again does not send it twice. */
	emailLink: (kind: "confirmEmail" | "confirmEmailChange", link: Id) =>
		["emailLink", kind, link] as const,
	userInfoAll: ["userInfo"] as const,
	userInfo: (userId?: string) => ["userInfo", userId ?? "self"] as const,
	/** Under `userInfoAll`, so a profile change refreshes the list too. */
	allUsers: ["userInfo", "all"] as const,
	/** What every account may do on the whole Kunbord. */
	instancePermissions: ["instancePermissions"] as const,
	userPreferences: (userId: Id) => ["userPreferences", userId] as const,
	notificationsAll: ["notifications"] as const,
	/** Scoped by user so a sign-in as someone else starts empty. */
	notifications: (userId: Id) => ["notifications", userId] as const,

	aiUsage: ["aiUsage"] as const,
	workspaceAiUsage: (workspaceId: string | undefined) =>
		["aiUsage", "workspace", workspaceId] as const,
	aiAllowance: (workspaceId: string | null | undefined) =>
		["aiAllowance", workspaceId] as const,
	aiAllowanceAll: ["aiAllowance"] as const,
};
