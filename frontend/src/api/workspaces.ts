import type {
	Workspace,
	WorkspaceAppearance,
	WorkspaceItemCount,
	WorkspacePublicity,
} from "@/lib/types/workspace";
import type {
	EmailInterval,
	WorkspaceAccess,
	WorkspaceEmailNotifications,
	WorkspacePermission,
} from "@/lib/types/workspaceAccess";
import { api, ignoringNotFound } from "./client";

export const getUserWorkspaces = () =>
	api.get("api/workspace").json<Array<Workspace>>();

/** How many items are on the boards of each of the signed-in user's workspaces. */
export const getWorkspaceItemCounts = () =>
	api.get("api/workspace/item-counts").json<Array<WorkspaceItemCount>>();

export const createWorkspace = (
	workspace: { name: string } & WorkspaceAppearance,
) => api.post("api/workspace", { json: workspace }).json<Workspace>();

/** Replaces both the icon and the colour. */
export const setWorkspaceAppearance = (
	id: string,
	{ icon, colorId }: WorkspaceAppearance,
) =>
	api
		.put(`api/workspace/${id}/appearance`, { json: { icon, colorId } })
		.json<Workspace>();

export const renameWorkspace = (id: string, name: string) => {
	const trimmed = name.trim();
	if (!trimmed) throw new Error("Workspace name cannot be empty.");
	return api
		.patch(`api/workspace/${id}/name`, { json: { name: trimmed } })
		.json<Workspace>();
};

const WORKSPACE_PUBLICITY_API = ["private", "shared"] as const;

type ApiWorkspacePublicity = (typeof WORKSPACE_PUBLICITY_API)[number];

function toApiWorkspacePublicity(
	publicity: WorkspacePublicity | string,
): ApiWorkspacePublicity | undefined {
	if (typeof publicity === "string") {
		return WORKSPACE_PUBLICITY_API.includes(publicity as ApiWorkspacePublicity)
			? (publicity as ApiWorkspacePublicity)
			: undefined;
	}
	return WORKSPACE_PUBLICITY_API[publicity];
}

export const setWorkspacePublicity = (
	id: string,
	publicity: WorkspacePublicity | "private" | "shared",
) => {
	const apiPublicity = toApiWorkspacePublicity(publicity);
	if (!apiPublicity) throw new Error("Workspace publicity is invalid.");
	return api
		.put(`api/workspace/${id}/publicity`, {
			json: { publicity: apiPublicity },
		})
		.json<Workspace>();
};

export const deleteWorkspace = (id: string) =>
	ignoringNotFound(api.delete(`api/workspace/${id}`));

/** Everyone with access to the workspace, owner included. */
export const getWorkspaceAccessList = (workspaceId: string) =>
	api
		.get("api/workspaceaccess", { searchParams: { workspaceId } })
		.json<Array<WorkspaceAccess>>();

export const deleteWorkspaceAccess = (workspaceId: string, userId: string) =>
	api.delete("api/workspaceaccess", { searchParams: { workspaceId, userId } });

export const leaveWorkspace = (workspaceId: string) =>
	api.delete("api/workspaceaccess/me", { searchParams: { workspaceId } });

export const updateWorkspaceAccess = (
	workspaceId: string,
	userId: string,
	permission: WorkspacePermission,
) =>
	api
		.patch("api/workspaceaccess", {
			searchParams: { workspaceId, userId },
			json: { permission },
		})
		.json<WorkspaceAccess>();

/** The signed-in user's own email setting in each shared workspace they are in. */
export const getEmailNotifications = () =>
	api
		.get("api/workspaceaccess/me/email-notifications")
		.json<Array<WorkspaceEmailNotifications>>();

export const updateEmailNotifications = (
	workspaceId: string,
	interval: EmailInterval,
) =>
	api
		.patch("api/workspaceaccess/me/email-notifications", {
			searchParams: { workspaceId },
			json: { interval },
		})
		.json<Pick<WorkspaceEmailNotifications, "interval">>();
