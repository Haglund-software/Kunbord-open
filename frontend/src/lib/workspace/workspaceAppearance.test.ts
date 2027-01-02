import { describe, expect, it } from "vitest";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import type { WorkspaceIconName } from "@/lib/types/workspace";
import {
	defaultWorkspaceColor,
	WORKSPACE_ICON_NAMES,
	workspaceColor,
} from "./workspaceAppearance";

const idOf = (name: string) => {
	const color = STATIC_BOARD_COLORS.find((c) => c.name === name);
	if (!color) throw new Error(`No ${name}`);
	return color.id;
};

describe("workspaceColor", () => {
	it("follows the icon until another colour is chosen", () => {
		expect(workspaceColor({ icon: "duck", colorId: null }).name).toBe("Yellow");
		expect(workspaceColor({ icon: "duck", colorId: idOf("Blue") }).name).toBe(
			"Blue",
		);
	});

	it("is gray without an icon, and can be changed there too", () => {
		expect(workspaceColor({ icon: null, colorId: null }).name).toBe("Gray");
		expect(workspaceColor({ icon: null, colorId: idOf("Pink") }).name).toBe(
			"Pink",
		);
	});

	it("falls back for an icon or a colour this version doesn't know", () => {
		const unknown = "comet" as WorkspaceIconName;
		expect(workspaceColor({ icon: unknown, colorId: null }).name).toBe("Gray");
		expect(workspaceColor({ icon: "rose", colorId: "gone" }).name).toBe(
			"Crimson",
		);
	});

	it("gives every icon a default colour of its own", () => {
		const defaults = WORKSPACE_ICON_NAMES.map(
			(icon) => defaultWorkspaceColor(icon).name,
		);
		expect(new Set(defaults).size).toBe(WORKSPACE_ICON_NAMES.length);
	});
});
