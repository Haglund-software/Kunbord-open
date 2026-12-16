import { describe, expect, it } from "vitest";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import {
	assignablePermissionsFor,
	canChangeCollaboratorPermission,
	canDeleteItems,
	canEditItems,
	canManageWorkspaceAccess,
	canManageWorkspaceAttributes,
	canManageWorkspaceBoards,
	canManageWorkspaceInvites,
	canPurgeArchivedItems,
	compareWorkspaceAccessByPermission,
	getUserPermission,
	isSharedWorkspaceReadOnly,
	isWorkspaceAccountOwner,
	isWorkspaceOwner,
	resolveWorkspacePermission,
} from "@/lib/workspaceAccess";
import { makeWorkspace } from "@/test/fixtures/workspace";

const profileFields = {
	id: "00000000-0000-0000-0000-000000000000",
	username: "",
} satisfies Pick<WorkspaceAccess, "id" | "username">;

describe("canManageWorkspaceAttributes", () => {
	it("allows edits on private workspaces without a permission lookup", () => {
		expect(canManageWorkspaceAttributes(false, undefined)).toBe(true);
		expect(canManageWorkspaceAttributes(false, "read")).toBe(true);
	});

	it("allows edits for the owner on shared workspaces", () => {
		expect(canManageWorkspaceAttributes(true, "owner")).toBe(true);
	});

	it("denies edits for non-owner roles on shared workspaces", () => {
		expect(canManageWorkspaceAttributes(true, "admin")).toBe(false);
		expect(canManageWorkspaceAttributes(true, "edit")).toBe(false);
		expect(canManageWorkspaceAttributes(true, "delete")).toBe(false);
		expect(canManageWorkspaceAttributes(true, "read")).toBe(false);
		expect(canManageWorkspaceAttributes(true, undefined)).toBe(false);
	});
});

describe("canManageWorkspaceBoards", () => {
	it("allows edits on private workspaces without a permission lookup", () => {
		expect(canManageWorkspaceBoards(false, undefined)).toBe(true);
		expect(canManageWorkspaceBoards(false, "read")).toBe(true);
	});

	it("allows edits for owner and admin on shared workspaces", () => {
		expect(canManageWorkspaceBoards(true, "owner")).toBe(true);
		expect(canManageWorkspaceBoards(true, "admin")).toBe(true);
	});

	it("denies edits for other roles on shared workspaces", () => {
		expect(canManageWorkspaceBoards(true, "edit")).toBe(false);
		expect(canManageWorkspaceBoards(true, "delete")).toBe(false);
		expect(canManageWorkspaceBoards(true, "read")).toBe(false);
		expect(canManageWorkspaceBoards(true, undefined)).toBe(false);
	});
});

describe("canEditItems", () => {
	it("allows edits on private workspaces without a permission lookup", () => {
		expect(canEditItems(false, undefined)).toBe(true);
		expect(canEditItems(false, "read")).toBe(true);
	});

	it("allows edit and higher roles on shared workspaces", () => {
		expect(canEditItems(true, "owner")).toBe(true);
		expect(canEditItems(true, "admin")).toBe(true);
		expect(canEditItems(true, "delete")).toBe(true);
		expect(canEditItems(true, "edit")).toBe(true);
	});

	it("denies read and pending access on shared workspaces", () => {
		expect(canEditItems(true, "read")).toBe(false);
		expect(canEditItems(true, undefined)).toBe(false);
	});
});

describe("canDeleteItems", () => {
	it("allows deletes on private workspaces without a permission lookup", () => {
		expect(canDeleteItems(false, undefined)).toBe(true);
		expect(canDeleteItems(false, "read")).toBe(true);
	});

	it("allows delete and higher roles on shared workspaces", () => {
		expect(canDeleteItems(true, "owner")).toBe(true);
		expect(canDeleteItems(true, "admin")).toBe(true);
		expect(canDeleteItems(true, "delete")).toBe(true);
	});

	it("denies edit, read, and pending access on shared workspaces", () => {
		expect(canDeleteItems(true, "edit")).toBe(false);
		expect(canDeleteItems(true, "read")).toBe(false);
		expect(canDeleteItems(true, undefined)).toBe(false);
	});
});

describe("canPurgeArchivedItems", () => {
	it("allows purge on private workspaces", () => {
		expect(canPurgeArchivedItems(false, undefined)).toBe(true);
	});

	it("allows only admin and owner on shared workspaces", () => {
		expect(canPurgeArchivedItems(true, "owner")).toBe(true);
		expect(canPurgeArchivedItems(true, "admin")).toBe(true);
		expect(canPurgeArchivedItems(true, "delete")).toBe(false);
		expect(canPurgeArchivedItems(true, "edit")).toBe(false);
	});
});

describe("isSharedWorkspaceReadOnly", () => {
	it("is read-only for shared workspaces with pending access", () => {
		expect(isSharedWorkspaceReadOnly(true, true, true)).toBe(true);
	});

	it("is read-only for shared workspaces without manage permission", () => {
		expect(isSharedWorkspaceReadOnly(true, false, false)).toBe(true);
	});

	it("is editable for shared workspaces with manage permission", () => {
		expect(isSharedWorkspaceReadOnly(true, false, true)).toBe(false);
	});

	it("is editable for private workspaces regardless of permission state", () => {
		expect(isSharedWorkspaceReadOnly(false, true, false)).toBe(false);
		expect(isSharedWorkspaceReadOnly(false, false, false)).toBe(false);
	});
});

describe("compareWorkspaceAccessByPermission", () => {
	it("orders owner, admin, delete, edit, then read", () => {
		const rows = [
			{ permission: "read" as const },
			{ permission: "owner" as const },
			{ permission: "edit" as const },
			{ permission: "admin" as const },
			{ permission: "delete" as const },
		];
		expect(
			[...rows]
				.sort(compareWorkspaceAccessByPermission)
				.map((row) => row.permission),
		).toEqual(["owner", "admin", "delete", "edit", "read"]);
	});
});

describe("isWorkspaceOwner", () => {
	const accessRows: Array<WorkspaceAccess> = [
		{
			userId: "owner-1",
			permission: "owner",
			workspaceId: "ws-1",
			...profileFields,
		},
		{
			userId: "admin-1",
			permission: "admin",
			workspaceId: "ws-1",
			...profileFields,
		},
	];

	it("returns true when the user is the owner", () => {
		expect(isWorkspaceOwner("owner-1", accessRows)).toBe(true);
	});

	it("returns false for non-owner roles and missing user id", () => {
		expect(isWorkspaceOwner("admin-1", accessRows)).toBe(false);
		expect(isWorkspaceOwner(undefined, accessRows)).toBe(false);
	});
});

describe("canManageWorkspaceAccess", () => {
	const accessRows: Array<WorkspaceAccess> = [
		{
			userId: "owner-1",
			permission: "owner",
			workspaceId: "ws-1",
			...profileFields,
		},
	];

	it("allows only the workspace owner", () => {
		expect(canManageWorkspaceAccess("owner-1", accessRows)).toBe(true);
		expect(canManageWorkspaceAccess("other-user", accessRows)).toBe(false);
		expect(canManageWorkspaceAccess(undefined, accessRows)).toBe(false);
	});
});

describe("canManageWorkspaceInvites", () => {
	const accessRows: Array<WorkspaceAccess> = [
		{
			userId: "owner-1",
			permission: "owner",
			workspaceId: "ws-1",
			...profileFields,
		},
		{
			userId: "admin-1",
			permission: "admin",
			workspaceId: "ws-1",
			...profileFields,
		},
		{
			userId: "edit-1",
			permission: "edit",
			workspaceId: "ws-1",
			...profileFields,
		},
	];

	it("allows owner and admin", () => {
		expect(canManageWorkspaceInvites("owner-1", accessRows)).toBe(true);
		expect(canManageWorkspaceInvites("admin-1", accessRows)).toBe(true);
	});

	it("denies other roles and missing user id", () => {
		expect(canManageWorkspaceInvites("edit-1", accessRows)).toBe(false);
		expect(canManageWorkspaceInvites(undefined, accessRows)).toBe(false);
		expect(canManageWorkspaceInvites("owner-1", [])).toBe(false);
	});
});

describe("resolveWorkspacePermission", () => {
	it("returns owner for private workspace without access field", () => {
		const workspace = makeWorkspace({
			id: "1",
			name: "Personal",
			access: undefined,
		});
		expect(resolveWorkspacePermission(workspace)).toBe("owner");
	});

	it("returns access for shared workspace when present", () => {
		const workspace = makeWorkspace({
			id: "2",
			name: "Team",
			publicity: "shared",
			access: "admin",
		});
		expect(resolveWorkspacePermission(workspace)).toBe("admin");
	});

	it("returns undefined for shared workspace without access field", () => {
		const workspace = makeWorkspace({
			id: "3",
			name: "Team",
			publicity: "shared",
			access: undefined,
		});
		expect(resolveWorkspacePermission(workspace)).toBeUndefined();
	});
});

describe("isWorkspaceAccountOwner", () => {
	it("treats a private workspace without access as the owner", () => {
		expect(
			isWorkspaceAccountOwner(
				makeWorkspace({ id: "1", name: "Personal", access: undefined }),
			),
		).toBe(true);
	});

	it("treats a shared workspace as owner only when access is owner", () => {
		expect(
			isWorkspaceAccountOwner(
				makeWorkspace({
					id: "2",
					name: "Team",
					publicity: "shared",
					access: "owner",
				}),
			),
		).toBe(true);
		expect(
			isWorkspaceAccountOwner(
				makeWorkspace({
					id: "3",
					name: "Team",
					publicity: "shared",
					access: undefined,
				}),
			),
		).toBe(false);
		expect(
			isWorkspaceAccountOwner(
				makeWorkspace({
					id: "4",
					name: "Team",
					publicity: "shared",
					access: "read",
				}),
			),
		).toBe(false);
	});
});

describe("useWorkspaceBoardManagementAccess readOnly matrix", () => {
	function boardReadOnly(
		isShared: boolean,
		permission: Parameters<typeof canManageWorkspaceBoards>[1],
		isAccessPending: boolean,
	) {
		const canManage = canManageWorkspaceBoards(isShared, permission);
		return isSharedWorkspaceReadOnly(isShared, isAccessPending, canManage);
	}

	it("matches hook behavior for shared workspaces", () => {
		expect(boardReadOnly(true, "admin", false)).toBe(false);
		expect(boardReadOnly(true, "edit", false)).toBe(true);
		expect(boardReadOnly(true, undefined, true)).toBe(true);
	});

	it("matches hook behavior for private workspaces", () => {
		expect(boardReadOnly(false, undefined, false)).toBe(false);
	});
});

describe("assignablePermissionsFor", () => {
	it("lets the owner hand out every collaborator level", () => {
		expect(assignablePermissionsFor("owner")).toEqual([
			"read",
			"edit",
			"delete",
			"admin",
		]);
	});

	it("keeps admin out of an admin's options", () => {
		expect(assignablePermissionsFor("admin")).toEqual([
			"read",
			"edit",
			"delete",
		]);
	});

	it("offers nothing to other roles", () => {
		expect(assignablePermissionsFor("delete")).toEqual([]);
		expect(assignablePermissionsFor(undefined)).toEqual([]);
	});
});

describe("canChangeCollaboratorPermission", () => {
	it("lets the owner change everyone but the owner row", () => {
		expect(canChangeCollaboratorPermission("owner", "admin")).toBe(true);
		expect(canChangeCollaboratorPermission("owner", "read")).toBe(true);
		expect(canChangeCollaboratorPermission("owner", "owner")).toBe(false);
	});

	it("lets admins change read, edit and delete but not admins or the owner", () => {
		expect(canChangeCollaboratorPermission("admin", "read")).toBe(true);
		expect(canChangeCollaboratorPermission("admin", "edit")).toBe(true);
		expect(canChangeCollaboratorPermission("admin", "delete")).toBe(true);
		expect(canChangeCollaboratorPermission("admin", "admin")).toBe(false);
		expect(canChangeCollaboratorPermission("admin", "owner")).toBe(false);
	});

	it("denies lower roles and unknown viewers", () => {
		expect(canChangeCollaboratorPermission("delete", "read")).toBe(false);
		expect(canChangeCollaboratorPermission(undefined, "read")).toBe(false);
	});
});

describe("getUserPermission", () => {
	it("finds the viewer's own row", () => {
		const rows: Array<WorkspaceAccess> = [
			{
				userId: "a",
				permission: "admin",
				workspaceId: "ws-1",
				...profileFields,
			},
		];
		expect(getUserPermission("a", rows)).toBe("admin");
		expect(getUserPermission("b", rows)).toBeUndefined();
		expect(getUserPermission(undefined, rows)).toBeUndefined();
	});
});
