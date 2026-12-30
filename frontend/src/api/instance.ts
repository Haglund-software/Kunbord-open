import type {
	AssignableInstanceRole,
	InstancePermissions,
	InstancePermissionsChange,
} from "@/lib/types/instance";
import { api } from "./client";

/** What every account may do. For the Owner and Admins; anyone else gets 403. */
export const getInstancePermissions = () =>
	api.get("api/instance/permissions").json<Array<InstancePermissions>>();

export const updateInstancePermissions = (change: InstancePermissionsChange) =>
	api
		.patch("api/instance/permissions", { json: change })
		.json<InstancePermissions>();

/** Owner only. */
export const setInstanceRole = async (body: {
	userId: string;
	role: AssignableInstanceRole;
}) => {
	await api.put("api/instance/role", { json: body });
};

/** Turns AI on or off for everyone, for the Owner and Admins. The session says which it is. */
export const setInstanceAi = async (enabled: boolean) => {
	await api.put("api/instance/ai", { json: { enabled } });
};
