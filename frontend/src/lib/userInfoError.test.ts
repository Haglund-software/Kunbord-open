import type { NormalizedOptions } from "ky";
import { HTTPError } from "ky";
import { describe, expect, it } from "vitest";
import {
	getUserInfoSaveErrorKind,
	readUserInfoErrorCode,
	USER_INFO_ERROR_CODES,
} from "@/lib/userInfoError";

function createHttpError(status: number, body: unknown): HTTPError {
	const response = new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});

	const error = new HTTPError(
		response,
		new Request("http://localhost/api/user/info"),
		{} as NormalizedOptions,
	);
	error.data = body;
	return error;
}

describe("readUserInfoErrorCode", () => {
	it("reads code from API payload", () => {
		expect(
			readUserInfoErrorCode({
				error: "Username is already taken.",
				code: USER_INFO_ERROR_CODES.USERNAME_TAKEN,
			}),
		).toBe(USER_INFO_ERROR_CODES.USERNAME_TAKEN);
	});

	it("returns empty string for invalid payload", () => {
		expect(readUserInfoErrorCode(null)).toBe("");
		expect(readUserInfoErrorCode({ error: "x" })).toBe("");
	});
});

describe("getUserInfoSaveErrorKind", () => {
	it("maps username_taken", async () => {
		await expect(
			getUserInfoSaveErrorKind(
				createHttpError(400, {
					error: "Username is already taken.",
					code: USER_INFO_ERROR_CODES.USERNAME_TAKEN,
				}),
			),
		).resolves.toBe("username_taken");
	});

	it("maps invalid_username", async () => {
		await expect(
			getUserInfoSaveErrorKind(
				createHttpError(400, {
					error: "Username is required.",
					code: USER_INFO_ERROR_CODES.INVALID_USERNAME,
				}),
			),
		).resolves.toBe("invalid_username");
	});

	it("maps save_failed", async () => {
		await expect(
			getUserInfoSaveErrorKind(
				createHttpError(400, {
					error: "Failed to save profile. Please try again.",
					code: USER_INFO_ERROR_CODES.SAVE_FAILED,
				}),
			),
		).resolves.toBe("save_failed");
	});

	it("maps unknown 400 codes to unknown", async () => {
		await expect(
			getUserInfoSaveErrorKind(
				createHttpError(400, { error: "Bad request.", code: "other" }),
			),
		).resolves.toBe("unknown");
	});

	it("maps non-HTTP errors to unknown", async () => {
		await expect(getUserInfoSaveErrorKind(new Error("network"))).resolves.toBe(
			"unknown",
		);
	});

	it("maps non-400 HTTP errors to unknown", async () => {
		await expect(
			getUserInfoSaveErrorKind(
				createHttpError(500, { error: "Server error." }),
			),
		).resolves.toBe("unknown");
	});
});
