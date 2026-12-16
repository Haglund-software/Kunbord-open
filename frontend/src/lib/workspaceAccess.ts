import { useAtomValue } from "jotai";
import type { Workspace } from "@/lib/types/workspace";
import type {
	WorkspaceAccess,
	WorkspacePermission,
} from "@/lib/types/workspaceAccess";
import { WorkspacePermissions } from "@/lib/types/workspaceAccess";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import { WorkspaceAccessAtom } from "@/utils/jotai/WorkspaceAccessAtom";

export function getSingleWorkspaceAccess(
	userId: string,
	workspaceId: string,
	accessRows: Array<WorkspaceAccess>,
): WorkspaceAccess | undefined {
	return accessRows.find(
		(access) => access.userId === userId && access.workspaceId === workspaceId,
	);
}

export function useSingleWorkspaceAccess(
	userId: string,
	workspaceId: string,
): WorkspaceAccess | undefined {
	const accessRows = useAtomValue(WorkspaceAccessAtom);
	return getSingleWorkspaceAccess(userId, workspaceId, accessRows);
}

export function resolveWorkspacePermission(
	workspace: Workspace | undefined,
): WorkspacePermission | undefined {
	if (!workspace) return undefined;
	if (!isSharedWorkspace(workspace.publicity)) return "owner";
	return workspace.access;
}

/** True when the signed-in user owns this workspace (not a collaborator). */
export function isWorkspaceAccountOwner(
	workspace: Pick<Workspace, "access" | "publicity"> | null | undefined,
): boolean {
	if (!workspace) return false;
	if (isSharedWorkspace(workspace.publicity))
		return workspace.access === "owner";
	return workspace.access === "owner" || workspace.access == null;
}

export function isWorkspaceOwner(
	userId: string | undefined,
	accessRows: Array<WorkspaceAccess>,
): boolean {
	if (!userId) return false;
	return accessRows.some(
		(access) => access.userId === userId && access.permission === "owner",
	);
}

export function canManageWorkspaceAccess(
	userId: string | undefined,
	accessRows: Array<WorkspaceAccess>,
): boolean {
	if (!userId) return false;
	return accessRows.some(
		(access) => access.userId === userId && access.permission === "owner",
	);
}

export function getUserPermission(
	userId: string | undefined,
	accessRows: Array<WorkspaceAccess>,
): WorkspacePermission | undefined {
	if (!userId) return undefined;
	return accessRows.find((access) => access.userId === userId)?.permission;
}

/** UI guard only; mirrors WorkspaceRules.CanGrantCollaboratorPermission. */
function canGrantPermission(
	viewer: WorkspacePermission | undefined,
	permission: WorkspacePermission,
): boolean {
	if (permission === "owner") return false;
	if (viewer === "owner") return true;
	return viewer === "admin" && permission !== "admin";
}

/** Levels the viewer may put on a collaborator. Admins cannot hand out admin. */
export function assignablePermissionsFor(
	viewer: WorkspacePermission | undefined,
): Array<WorkspacePermission> {
	return WorkspacePermissions.filter((permission) =>
		canGrantPermission(viewer, permission),
	);
}

/**
 * Whether the viewer may change a collaborator's level at all. The viewer must be able to grant the
 * collaborator's current level, so admins cannot touch other admins and nobody changes the owner row.
 * UI guard only; backend enforces authorization on mutations.
 */
export function canChangeCollaboratorPermission(
	viewer: WorkspacePermission | undefined,
	current: WorkspacePermission,
): boolean {
	return canGrantPermission(viewer, current);
}

export function useCanManageWorkspaceAccess(
	userId: string | undefined,
): boolean {
	const accessRows = useAtomValue(WorkspaceAccessAtom);
	return canManageWorkspaceAccess(userId, accessRows);
}

export function canManageWorkspaceInvites(
	userId: string | undefined,
	accessRows: Array<WorkspaceAccess>,
): boolean {
	if (!userId) return false;
	return accessRows.some(
		(access) =>
			access.userId === userId &&
			(access.permission === "owner" || access.permission === "admin"),
	);
}

export function useCanManageWorkspaceInvites(
	userId: string | undefined,
): boolean {
	const accessRows = useAtomValue(WorkspaceAccessAtom);
	return canManageWorkspaceInvites(userId, accessRows);
}

/** UI guard only; backend enforces authorization on mutations. */
export function canManageWorkspaceAttributes(
	isShared: boolean,
	permission: WorkspacePermission | undefined,
): boolean {
	if (!isShared) return true;
	return permission === "owner";
}

/** UI guard only; backend enforces authorization on mutations. */
export function canManageWorkspaceBoards(
	isShared: boolean,
	permission: WorkspacePermission | undefined,
): boolean {
	if (!isShared) return true;
	return permission === "owner" || permission === "admin";
}

const permissionRank: Record<WorkspacePermission, number> = {
	owner: 0,
	admin: 1,
	delete: 2,
	edit: 3,
	read: 4,
};

/** Owner first, then admin, delete, edit, and read. */
export function compareWorkspaceAccessByPermission(
	a: Pick<WorkspaceAccess, "permission">,
	b: Pick<WorkspaceAccess, "permission">,
): number {
	return permissionRank[a.permission] - permissionRank[b.permission];
}

function hasAtLeast(
	permission: WorkspacePermission | undefined,
	minimum: WorkspacePermission,
): boolean {
	if (!permission) return false;
	return permissionRank[permission] <= permissionRank[minimum];
}

/** UI guard only; backend enforces authorization on mutations. */
export function canEditItems(
	isShared: boolean,
	permission: WorkspacePermission | undefined,
): boolean {
	if (!isShared) return true;
	return hasAtLeast(permission, "edit");
}

/** UI guard only; backend enforces authorization on mutations. */
export function canDeleteItems(
	isShared: boolean,
	permission: WorkspacePermission | undefined,
): boolean {
	if (!isShared) return true;
	return hasAtLeast(permission, "delete");
}

/** Permanent delete of archived items. UI guard only; backend enforces it. */
export function canPurgeArchivedItems(
	isShared: boolean,
	permission: WorkspacePermission | undefined,
): boolean {
	if (!isShared) return true;
	return hasAtLeast(permission, "admin");
}

/** The activity log exists only for shared workspaces, and only admins and the owner may read it. */
export function canViewWorkspaceLogs(
	isShared: boolean,
	permission: WorkspacePermission | undefined,
): boolean {
	return isShared && hasAtLeast(permission, "admin");
}

export function isSharedWorkspaceReadOnly(
	isShared: boolean,
	isAccessPending: boolean,
	canManage: boolean,
): boolean {
	return isShared && (isAccessPending || !canManage);
}
