import type { InstanceRole } from "@/api/auth";

/** What one account may do on the whole Kunbord. The Owner may always do both. */
export interface InstancePermissions {
	userId: string;
	canUseAi: boolean;
	canCreateWorkspaces: boolean;
	/** Whether the signed-in user may change these. */
	canChange: boolean;
}

/** A field left out stays as it is. */
export interface InstancePermissionsChange {
	userId: string;
	canUseAi?: boolean;
	canCreateWorkspaces?: boolean;
}

/** The roles the Owner can give; handing over ownership is not a role change. */
export type AssignableInstanceRole = Exclude<InstanceRole, "Owner">;
