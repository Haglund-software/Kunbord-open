import type { HTTPError } from "ky";
import { isHTTPError } from "ky";

export type UserInfoSaveErrorKind =
	| "invalid_username"
	| "username_taken"
	| "save_failed"
	| "unknown";

export const USER_INFO_ERROR_CODES = {
	INVALID_USERNAME: "invalid_username",
	USERNAME_TAKEN: "username_taken",
	SAVE_FAILED: "save_failed",
} as const;

export function readUserInfoErrorCode(payload: unknown): string {
	if (typeof payload !== "object" || payload === null || !("code" in payload)) {
		return "";
	}

	const { code } = payload as { code?: unknown };
	return typeof code === "string" ? code : "";
}

async function readHttpErrorPayload(error: HTTPError): Promise<unknown> {
	if (error.data !== undefined) {
		return error.data;
	}

	try {
		return await error.response.json();
	} catch {
		return undefined;
	}
}

export async function getUserInfoSaveErrorKind(
	error: unknown,
): Promise<UserInfoSaveErrorKind> {
	if (!isHTTPError(error)) return "unknown";

	if (error.response.status !== 400) return "unknown";

	const code = readUserInfoErrorCode(await readHttpErrorPayload(error));
	if (!code) return "unknown";

	switch (code) {
		case USER_INFO_ERROR_CODES.INVALID_USERNAME:
			return "invalid_username";
		case USER_INFO_ERROR_CODES.USERNAME_TAKEN:
			return "username_taken";
		case USER_INFO_ERROR_CODES.SAVE_FAILED:
			return "save_failed";
		default:
			return "unknown";
	}
}
