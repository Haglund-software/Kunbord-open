import type { BoardColor } from "./board";

export const USER_INFO_FIELD_MAX_LENGTH = 40;

export interface UserInfo {
	id: string;
	username: string;
	avatarColor: BoardColor | null;
}

export interface PutUserInfoRequest {
	username: string;
	avatarColorId?: string | null;
}
