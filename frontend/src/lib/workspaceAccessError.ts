import { isHTTPError } from "ky";
import type { ISettingsWorkspaceAccess } from "@/i18n/ITranslations";

type AccessToasts = ISettingsWorkspaceAccess["toasts"];

/** Backend error strings from WorkspaceAccessController. */
export const WORKSPACE_ACCESS_BACKEND_ERRORS = {
	NOT_SHARED_INVITE: "Collaborators can only be invited to a shared workspace.",
	NOT_SHARED_UPDATE: "Collaborators can only be updated on a shared workspace.",
	USER_ID_EMPTY: "User ID cannot be empty.",
	ADMIN_OWNER_ONLY:
		"Only the workspace owner can change or grant admin access.",
	CONCURRENT_UPDATE: "Concurrent update detected. Please retry.",
} as const;

const NOT_SHARED_ERRORS = new Set<string>([
	WORKSPACE_ACCESS_BACKEND_ERRORS.NOT_SHARED_INVITE,
	WORKSPACE_ACCESS_BACKEND_ERRORS.NOT_SHARED_UPDATE,
]);

function readApiErrorField(payload: unknown, field: "error"): string {
	if (typeof payload !== "object" || payload === null || !(field in payload)) {
		return "";
	}

	const value = (payload as Record<string, unknown>)[field];
	return typeof value === "string" ? value : "";
}

export function mapWorkspaceAccessError(
	status: number,
	apiError: string,
	t: AccessToasts,
): { title: string; description?: string } {
	if (status === 403) {
		if (apiError === WORKSPACE_ACCESS_BACKEND_ERRORS.ADMIN_OWNER_ONLY) {
			return { title: t.adminOwnerOnly };
		}
		return { title: t.ownerOnly };
	}

	if (status === 409) {
		if (apiError === WORKSPACE_ACCESS_BACKEND_ERRORS.CONCURRENT_UPDATE) {
			return { title: t.concurrentUpdate };
		}
		return { title: t.alreadyHasAccess };
	}

	if (status === 400) {
		if (NOT_SHARED_ERRORS.has(apiError)) {
			return { title: t.notShared };
		}
		if (apiError === WORKSPACE_ACCESS_BACKEND_ERRORS.USER_ID_EMPTY) {
			return { title: t.invalidUserId };
		}
	}

	return { title: t.failed, description: t.tryAgain };
}

export async function getWorkspaceAccessErrorToast(
	error: unknown,
	t: AccessToasts,
): Promise<{ title: string; description?: string }> {
	if (!isHTTPError(error)) {
		return { title: t.failed, description: t.tryAgain };
	}

	const status = error.response.status;
	let apiError: string;
	try {
		const data: unknown = await error.response.json();
		apiError = readApiErrorField(data, "error");
	} catch {
		apiError = "";
	}

	return mapWorkspaceAccessError(status, apiError, t);
}
