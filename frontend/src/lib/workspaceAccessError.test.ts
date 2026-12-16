import { describe, expect, it } from "vitest";
import {
	mapWorkspaceAccessError,
	WORKSPACE_ACCESS_BACKEND_ERRORS,
} from "@/lib/workspaceAccessError";

const toasts = {
	added: "added",
	removed: "removed",
	left: "left",
	updated: "updated",
	failed: "failed",
	ownerOnly: "ownerOnly",
	adminOwnerOnly: "adminOwnerOnly",
	concurrentUpdate: "concurrentUpdate",
	tryAgain: "tryAgain",
	alreadyHasAccess: "alreadyHasAccess",
	notShared: "notShared",
	invalidUserId: "invalidUserId",
};

describe("mapWorkspaceAccessError", () => {
	it("maps 403 to ownerOnly", () => {
		expect(mapWorkspaceAccessError(403, "", toasts)).toEqual({
			title: "ownerOnly",
		});
	});

	it("maps the admin-restriction 403 to adminOwnerOnly", () => {
		expect(
			mapWorkspaceAccessError(
				403,
				WORKSPACE_ACCESS_BACKEND_ERRORS.ADMIN_OWNER_ONLY,
				toasts,
			),
		).toEqual({ title: "adminOwnerOnly" });
	});

	it("maps the concurrent-update 409 to concurrentUpdate", () => {
		expect(
			mapWorkspaceAccessError(
				409,
				WORKSPACE_ACCESS_BACKEND_ERRORS.CONCURRENT_UPDATE,
				toasts,
			),
		).toEqual({ title: "concurrentUpdate" });
	});

	it("maps 409 to alreadyHasAccess", () => {
		expect(mapWorkspaceAccessError(409, "", toasts)).toEqual({
			title: "alreadyHasAccess",
		});
	});

	it("maps not-shared invite error to notShared", () => {
		expect(
			mapWorkspaceAccessError(
				400,
				WORKSPACE_ACCESS_BACKEND_ERRORS.NOT_SHARED_INVITE,
				toasts,
			),
		).toEqual({ title: "notShared" });
	});

	it("maps not-shared update error to notShared", () => {
		expect(
			mapWorkspaceAccessError(
				400,
				WORKSPACE_ACCESS_BACKEND_ERRORS.NOT_SHARED_UPDATE,
				toasts,
			),
		).toEqual({ title: "notShared" });
	});

	it("maps empty user id error to invalidUserId", () => {
		expect(
			mapWorkspaceAccessError(
				400,
				WORKSPACE_ACCESS_BACKEND_ERRORS.USER_ID_EMPTY,
				toasts,
			),
		).toEqual({ title: "invalidUserId" });
	});

	it("falls back to failed for unknown 400 errors", () => {
		expect(mapWorkspaceAccessError(400, "Unknown error.", toasts)).toEqual({
			title: "failed",
			description: "tryAgain",
		});
	});

	it("falls back to failed for non-HTTP-like statuses", () => {
		expect(mapWorkspaceAccessError(500, "", toasts)).toEqual({
			title: "failed",
			description: "tryAgain",
		});
	});
});
