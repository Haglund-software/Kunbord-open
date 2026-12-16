import type { NormalizedOptions } from "ky";
import { HTTPError } from "ky";
import { describe, expect, it } from "vitest";
import { readAuthError } from "@/lib/auth/authErrors";

function httpError(status: number, body: unknown, { bodyRead = true } = {}) {
	const response = new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
	const error = new HTTPError(
		response,
		new Request("http://localhost/api/auth/register"),
		{} as NormalizedOptions,
	);
	if (bodyRead) {
		// What ky does before it throws: the body is read into `data` and can no longer be cloned.
		void response.text();
		error.data = body;
	}
	return error;
}

describe("readAuthError", () => {
	it("reads the code and Identity errors from a body ky has already read", async () => {
		await expect(
			readAuthError(
				httpError(400, {
					code: "username_taken",
					errors: ["DuplicateUserName"],
				}),
			),
		).resolves.toEqual({
			code: "username_taken",
			errors: ["DuplicateUserName"],
		});
	});

	it("reads the body itself when ky has not", async () => {
		await expect(
			readAuthError(
				httpError(403, { code: "invite_invalid" }, { bodyRead: false }),
			),
		).resolves.toEqual({ code: "invite_invalid", errors: [] });
	});

	it("falls back on the status when the body has no code", async () => {
		await expect(readAuthError(httpError(429, null))).resolves.toEqual({
			code: "rate_limited",
			errors: [],
		});
		await expect(readAuthError(httpError(400, "bad"))).resolves.toEqual({
			code: "invalid_request",
			errors: [],
		});
	});

	it("treats anything but an HTTP error as unreachable", async () => {
		await expect(readAuthError(new TypeError("fetch failed"))).resolves.toEqual(
			{ code: "network", errors: [] },
		);
	});
});
