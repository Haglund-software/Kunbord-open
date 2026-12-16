import type { NormalizedOptions } from "ky";
import { HTTPError } from "ky";
import { describe, expect, it } from "vitest";
import { WorkspacePublicity } from "@/lib/types/workspace";
import {
	canMakeWorkspacePrivate,
	isSharedWorkspace,
	isWorkspaceHasMembersError,
	WORKSPACE_HAS_MEMBERS_CODE,
} from "@/lib/workspacePublicity";

describe("isSharedWorkspace", () => {
	it("returns false for private as string", () => {
		expect(isSharedWorkspace("private")).toBe(false);
	});

	it("returns true for shared as string", () => {
		expect(isSharedWorkspace("shared")).toBe(true);
	});

	it("returns false for private as number", () => {
		expect(isSharedWorkspace(WorkspacePublicity.private)).toBe(false);
	});

	it("returns true for shared as number", () => {
		expect(isSharedWorkspace(WorkspacePublicity.shared)).toBe(true);
	});
});

describe("canMakeWorkspacePrivate", () => {
	it("allows a private workspace", () => {
		expect(
			canMakeWorkspacePrivate({ publicity: "private", numberOfMembers: 0 }),
		).toBe(true);
	});

	it("allows a shared workspace without collaborators", () => {
		expect(
			canMakeWorkspacePrivate({ publicity: "shared", numberOfMembers: 0 }),
		).toBe(true);
	});

	it("blocks a shared workspace with collaborators", () => {
		expect(
			canMakeWorkspacePrivate({
				publicity: WorkspacePublicity.shared,
				numberOfMembers: 2,
			}),
		).toBe(false);
	});
});

describe("isWorkspaceHasMembersError", () => {
	function httpError(status: number, body: unknown): HTTPError {
		const request = new Request("http://localhost/api/workspace/1/publicity");
		const response = new Response(JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		});
		return new HTTPError(response, request, {} as NormalizedOptions);
	}

	it("matches a 409 with the workspace_has_members code", async () => {
		await expect(
			isWorkspaceHasMembersError(
				httpError(409, { code: WORKSPACE_HAS_MEMBERS_CODE }),
			),
		).resolves.toBe(true);
	});

	it("ignores other conflicts and non-HTTP errors", async () => {
		await expect(
			isWorkspaceHasMembersError(httpError(409, { error: "Concurrent" })),
		).resolves.toBe(false);
		await expect(isWorkspaceHasMembersError(new Error("boom"))).resolves.toBe(
			false,
		);
	});
});
