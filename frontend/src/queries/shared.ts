export const MINUTE_MS = 60 * 1000;
export const WEEK_MS = 7 * 24 * 60 * MINUTE_MS;

/** Access lists can change when collaborators are added or removed. */
export const ACCESS_LIST_STALE_MS = 5 * MINUTE_MS;

/**
 * For workspace queries: `enabled` keeps them from running without a
 * workspace, and this narrows the id for the API call.
 */
export function requireWorkspaceId(workspaceId: string | null | undefined) {
	if (!workspaceId) throw new Error("No workspace selected");
	return workspaceId;
}
