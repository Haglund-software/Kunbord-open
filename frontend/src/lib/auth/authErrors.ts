import type { HTTPError } from "ky";
import { isHTTPError } from "ky";
import type { IAuthPages } from "@/i18n/ITranslations";

/** What went wrong with an auth request, from the API's `{ error, code, errors }` body. */
export interface AuthError {
	/**
	 * The API's `code` (`invalid_credentials`, `email_taken`, …); `rate_limited` for any 429 without one,
	 * `invalid_request` for a 400 without one (the API's own field checks), `network` when the API could not be
	 * reached, or `unknown`.
	 */
	code: string;
	/** Identity's error codes (`PasswordTooShort`, `DuplicateEmail`, …) for a refused password or account. */
	errors: Array<string>;
}

/** The error body: ky has usually read it into `data` already, and a body that has been read cannot be cloned. */
async function readErrorBody(
	error: HTTPError,
): Promise<{ code?: unknown; errors?: unknown } | null> {
	let raw: unknown = error.data;
	if (raw === undefined) {
		try {
			raw = await error.response.clone().json();
		} catch {
			return null;
		}
	}
	return typeof raw === "object" && raw !== null
		? (raw as { code?: unknown; errors?: unknown })
		: null;
}

export async function readAuthError(error: unknown): Promise<AuthError> {
	if (!isHTTPError(error)) return { code: "network", errors: [] };

	const { status } = error.response;
	const body = await readErrorBody(error);
	const errors = Array.isArray(body?.errors)
		? body.errors.filter((e): e is string => typeof e === "string")
		: [];

	if (typeof body?.code === "string") return { code: body.code, errors };
	if (status === 429) return { code: "rate_limited", errors };
	if (status === 400) return { code: "invalid_request", errors };
	return { code: "unknown", errors };
}

/** Identity refused the password for its length (the only rule this instance sets). */
export function isPasswordTooShort(error: AuthError): boolean {
	return error.errors.includes("PasswordTooShort");
}

export function isEmailTaken(error: AuthError): boolean {
	return (
		error.code === "email_taken" ||
		error.errors.includes("DuplicateEmail") ||
		error.errors.includes("DuplicateUserName")
	);
}

/** The message for errors any auth form can get; each page handles its own codes before this. */
export function authErrorMessage(code: string, t: IAuthPages): string {
	switch (code) {
		case "locked_out":
			return t.lockedOut;
		case "rate_limited":
			return t.rateLimited;
		case "invalid_request":
			return t.checkFields;
		case "network":
			return t.unreachable;
		default:
			return t.unexpected;
	}
}
