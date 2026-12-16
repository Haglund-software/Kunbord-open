import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import type {
	JoinWorkspaceInviteRequest,
	WorkspaceInvite,
	WorkspaceInviteCreated,
} from "@/lib/types/workspaceInvite";
import { api, ignoringNotFound } from "./client";

export const getWorkspaceInvites = (workspaceId: string) =>
	api
		.get("api/workspaceinvite", { searchParams: { workspaceId } })
		.json<Array<WorkspaceInvite>>();

/** Every link grants read access and lasts 30 minutes; the API takes neither. */
export const createWorkspaceInvite = (workspaceId: string) =>
	api
		.post("api/workspaceinvite", { searchParams: { workspaceId } })
		.json<WorkspaceInviteCreated>();

export const deleteWorkspaceInvite = (workspaceId: string, inviteId: string) =>
	ignoringNotFound(
		api.delete("api/workspaceinvite", {
			searchParams: { workspaceId, inviteId },
		}),
	);

/** `body.token` is the invite link's token, not the session token. */
export const joinWorkspaceInvite = (body: JoinWorkspaceInviteRequest) =>
	api.post("api/workspaceinvite/join", { json: body }).json<WorkspaceAccess>();
