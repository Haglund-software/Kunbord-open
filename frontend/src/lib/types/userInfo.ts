import type { InstanceRole } from "@/api/auth";
import type { BoardColor } from "./board";

export const USER_INFO_FIELD_MAX_LENGTH = 40;

export interface UserInfo {
	id: string;
	username: string;
	avatarColor: BoardColor | null;
}

/** An account in the list of every account on this Kunbord. */
export interface InstanceUser extends UserInfo {
	role: InstanceRole;
}

export interface PutUserInfoRequest {
	username: string;
	avatarColorId?: string | null;
}
