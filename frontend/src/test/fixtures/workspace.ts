import type { Workspace } from "@/lib/types/workspace";

export function makeWorkspace(
	overrides: Partial<Workspace> & Pick<Workspace, "id" | "name">,
): Workspace {
	return {
		boardCount: 0,
		createdAt: "",
		updatedAt: "",
		numberOfMembers: 1,
		publicity: "private",
		access: "owner",
		...overrides,
	};
}
