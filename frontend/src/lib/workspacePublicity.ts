import { isHTTPError } from "ky";
import type { LucideIcon } from "lucide-react";
import { HatGlasses, UserGroup } from "lucide-react";
import type { Workspace } from "@/lib/types/workspace";
import { WorkspacePublicity } from "@/lib/types/workspace";

export type NormalizedWorkspacePublicity = "private" | "shared";

const PUBLICITY_BY_VALUE: Record<number, NormalizedWorkspacePublicity> = {
	[WorkspacePublicity.private]: "private",
	[WorkspacePublicity.shared]: "shared",
};

export function normalizeWorkspacePublicity(
	publicity: Workspace["publicity"],
): NormalizedWorkspacePublicity {
	if (typeof publicity === "string") {
		if (publicity === "private" || publicity === "shared") return publicity;
	}
	if (typeof publicity === "number" && publicity in PUBLICITY_BY_VALUE) {
		return PUBLICITY_BY_VALUE[publicity];
	}
	return "private";
}

export function isSharedWorkspace(publicity: Workspace["publicity"]): boolean {
	return normalizeWorkspacePublicity(publicity) === "shared";
}

export interface WorkspacePublicityMeta {
	labelKey: NormalizedWorkspacePublicity;
	colorPalette: string;
	Icon: LucideIcon;
}

export function getWorkspacePublicityMeta(
	publicity: Workspace["publicity"],
): WorkspacePublicityMeta {
	const normalized = normalizeWorkspacePublicity(publicity);
	switch (normalized) {
		case "shared":
			return { labelKey: "shared", colorPalette: "blue", Icon: UserGroup };
		default:
			return {
				labelKey: "private",
				colorPalette: "gray",
				Icon: HatGlasses,
			};
	}
}

export function toWorkspacePublicity(
	value: NormalizedWorkspacePublicity,
): WorkspacePublicity {
	return value === "shared"
		? WorkspacePublicity.shared
		: WorkspacePublicity.private;
}

/** Error code the API returns with 409 when a shared workspace with collaborators is made private. */
export const WORKSPACE_HAS_MEMBERS_CODE = "workspace_has_members";

/**
 * A shared workspace cannot go straight back to private while collaborators have access.
 * The owner removes them first, or deletes the workspace. Backend enforces this too.
 */
export function canMakeWorkspacePrivate(
	workspace: Pick<Workspace, "publicity" | "numberOfMembers">,
): boolean {
	if (!isSharedWorkspace(workspace.publicity)) return true;
	return workspace.numberOfMembers <= 0;
}

export async function isWorkspaceHasMembersError(
	error: unknown,
): Promise<boolean> {
	if (!isHTTPError(error) || error.response.status !== 409) return false;
	let payload: unknown = error.data;
	if (payload === undefined) {
		try {
			payload = await error.response.clone().json();
		} catch {
			return false;
		}
	}
	return (
		typeof payload === "object" &&
		payload !== null &&
		(payload as { code?: unknown }).code === WORKSPACE_HAS_MEMBERS_CODE
	);
}
