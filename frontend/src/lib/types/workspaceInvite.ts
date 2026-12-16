import type { WorkspacePermission } from "./workspaceAccess";

export type WorkspaceInvite = {
	id: string;
	/** Who created the invite; null once they are no longer a member. */
	ownerId: string | null;
	workspaceId: string;
	defaultPermission: WorkspacePermission;
	expiration: string;
	redeemedAt?: string | null;
};

export type WorkspaceInviteCreated = {
	id: string;
	hash: string;
	expiration: string;
};

export type JoinWorkspaceInviteRequest = {
	id: string;
	hash: string;
};
