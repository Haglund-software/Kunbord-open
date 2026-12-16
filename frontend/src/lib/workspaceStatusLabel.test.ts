import { describe, expect, it } from "vitest";
import { WorkspacePublicity } from "@/lib/types/workspace";
import { getWorkspaceStatusAriaLabel } from "@/lib/workspaceStatusLabel";
import { makeWorkspace } from "@/test/fixtures/workspace";

describe("getWorkspaceStatusAriaLabel", () => {
	it("returns publicity for a private workspace", () => {
		const workspace = makeWorkspace({ id: "1", name: "Personal" });
		expect(getWorkspaceStatusAriaLabel(workspace, "en")).toBe("Private");
	});

	it("includes permission when provided for a shared workspace", () => {
		const workspace = makeWorkspace({
			id: "2",
			name: "Team",
			publicity: "shared",
		});
		expect(
			getWorkspaceStatusAriaLabel(workspace, "en", { permission: "edit" }),
		).toBe("Shared, Edit");
	});

	it("includes namePrefix when provided", () => {
		const workspace = makeWorkspace({ id: "3", name: "Dev" });
		expect(
			getWorkspaceStatusAriaLabel(workspace, "en", {
				namePrefix: "Workspace: Dev",
			}),
		).toBe("Workspace: Dev, Private");
	});

	it("handles numeric publicity enum values", () => {
		const workspace = makeWorkspace({
			id: "4",
			name: "Shared team",
			publicity: WorkspacePublicity.shared,
		});
		expect(
			getWorkspaceStatusAriaLabel(workspace, "en", { permission: "owner" }),
		).toBe("Shared, Owner");
	});
});
