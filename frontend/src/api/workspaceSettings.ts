import type { UserWorkspaceSettings } from "@/lib/types/userWorkspaceSettings";
import type { WorkspaceLogsPage } from "@/lib/types/workspaceLogs";
import type {
	LogRetentionDays,
	WorkspacePreferences,
	WorkspaceSettings,
} from "@/lib/types/workspaceSettings";
import { api } from "./client";

export const getWorkspaceSettings = (workspaceId: string) =>
	api
		.get("api/workspacesettings", { searchParams: { workspaceId } })
		.json<WorkspaceSettings>();

export const updateWorkspacePreferences = (
	preferences: Partial<WorkspacePreferences>,
	workspaceId: string,
) =>
	api
		.patch("api/workspacesettings/preferences", {
			searchParams: { workspaceId },
			json: preferences,
		})
		.json<WorkspaceSettings>();

/** The signed-in user's own settings for one workspace. */
export const getUserWorkspaceSettings = (workspaceId: string) =>
	api
		.get(`api/userworkspacesettings/${workspaceId}`)
		.json<UserWorkspaceSettings>();

export const updateUserWorkspaceSettings = (
	settings: Partial<UserWorkspaceSettings>,
	workspaceId: string,
) =>
	api
		.patch(`api/userworkspacesettings/${workspaceId}`, { json: settings })
		.json<UserWorkspaceSettings>();

export const updateLogRetention = (
	logRetentionDays: LogRetentionDays,
	workspaceId: string,
) =>
	api
		.patch("api/workspacesettings/logging", {
			searchParams: { workspaceId },
			json: { logRetentionDays },
		})
		.json<WorkspaceSettings>();

/** One page of the activity log, newest first. `before` is the previous page's cursor. */
export const getWorkspaceLogs = (workspaceId: string, before?: string) =>
	api
		.get("api/workspacelogs", {
			searchParams: before ? { workspaceId, before } : { workspaceId },
		})
		.json<WorkspaceLogsPage>();
