import { describe, expect, it } from "vitest";
import { buildWorkspaceInviteUrl } from "@/lib/buildWorkspaceInviteUrl";

describe("buildWorkspaceInviteUrl", () => {
	it("builds origin, id query, and token query", () => {
		expect(
			buildWorkspaceInviteUrl(
				"11111111-1111-1111-1111-111111111111",
				"plain-token",
				"https://kunbord.example",
			),
		).toBe(
			"https://kunbord.example/invite?id=11111111-1111-1111-1111-111111111111&token=plain-token",
		);
	});

	it("encodes token query values", () => {
		expect(buildWorkspaceInviteUrl("id", "a+b/c", "https://example.com")).toBe(
			"https://example.com/invite?id=id&token=a%2Bb%2Fc",
		);
	});
});
