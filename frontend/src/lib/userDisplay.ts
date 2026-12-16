import type { UserInfo } from "@/lib/types/userInfo";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";

export function resolveUserDisplayName(info: UserInfo): string {
	return info.username.trim();
}

export function resolveWorkspaceAccessDisplayName(
	access: Pick<WorkspaceAccess, "userId" | "username">,
): string {
	return access.username.trim() || access.userId;
}
