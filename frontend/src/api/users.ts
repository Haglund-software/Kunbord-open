import type {
	InstanceUser,
	PutUserInfoRequest,
	UserInfo,
} from "@/lib/types/userInfo";
import type { UserPreferences } from "@/lib/types/userPreferences";
import { api } from "./client";

/**
 * Permanently deletes the signed-in user's account: their workspaces (for their members too), their access to
 * others' workspaces, their profile, and their sign-in account.
 */
export const deleteCurrentUser = async () => {
	await api.delete("api/user/me");
};

/** The signed-in user's profile, or another user's when `userId` is given. */
export const getUserInfo = (userId?: string) => {
	const targetUserId = userId?.trim();
	return api
		.get("api/user/info", {
			...(targetUserId ? { searchParams: { userId: targetUserId } } : {}),
		})
		.json<UserInfo>();
};

/** Every account on this Kunbord: the Owner, the Admins and then everyone else, each by username. */
export const getAllUsers = () =>
	api.get("api/user/all").json<Array<InstanceUser>>();

export const updateUserInfo = (body: PutUserInfoRequest) =>
	api.put("api/user/info", { json: body }).json<UserInfo>();

export const getUserPreferences = () =>
	api.get("api/userpreferences").json<UserPreferences>();

export const updateUserPreferences = (preferences: Partial<UserPreferences>) =>
	api
		.patch("api/userpreferences", { json: preferences })
		.json<UserPreferences>();
