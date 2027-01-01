import type { LucideIcon } from "lucide-react";
import {
	Astroid,
	Bird,
	Bug,
	Clover,
	Club,
	Coffee,
	Duck,
	Feather,
	Flower,
	Leaf,
	Mountain,
	Rose,
	Spade,
	Sprout,
	Stone,
	Volcano,
} from "lucide-react";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import type { BoardColor, ColorName } from "@/lib/types/board";
import type {
	WorkspaceAppearance,
	WorkspaceIconName,
} from "@/lib/types/workspace";

/** In the order the picker shows them. Each has a default colour of its own. */
export const WORKSPACE_ICONS: Record<
	WorkspaceIconName,
	{ Icon: LucideIcon; defaultColor: ColorName }
> = {
	sprout: { Icon: Sprout, defaultColor: "Lime" },
	clover: { Icon: Clover, defaultColor: "Green" },
	leaf: { Icon: Leaf, defaultColor: "Forest" },
	club: { Icon: Club, defaultColor: "Sea" },
	mountain: { Icon: Mountain, defaultColor: "Teal" },
	feather: { Icon: Feather, defaultColor: "Cyan" },
	bird: { Icon: Bird, defaultColor: "Blue" },
	astroid: { Icon: Astroid, defaultColor: "Cobalt" },
	spade: { Icon: Spade, defaultColor: "Purple" },
	flower: { Icon: Flower, defaultColor: "Pink" },
	rose: { Icon: Rose, defaultColor: "Crimson" },
	bug: { Icon: Bug, defaultColor: "Red" },
	volcano: { Icon: Volcano, defaultColor: "Orange" },
	duck: { Icon: Duck, defaultColor: "Yellow" },
	coffee: { Icon: Coffee, defaultColor: "Brown" },
	stone: { Icon: Stone, defaultColor: "Gray" },
};

export const WORKSPACE_ICON_NAMES = Object.keys(
	WORKSPACE_ICONS,
) as Array<WorkspaceIconName>;

/** Also for a workspace without an icon, which shows a letter. */
const NO_ICON_COLOR: ColorName = "Gray";

/** False for no icon, and for one from a newer backend than this app. */
export function isWorkspaceIcon(
	icon: string | null | undefined,
): icon is WorkspaceIconName {
	return icon != null && Object.hasOwn(WORKSPACE_ICONS, icon);
}

/** The colour a workspace has until someone picks another for it. */
export function defaultWorkspaceColor(
	icon: WorkspaceAppearance["icon"],
): BoardColor {
	const name = isWorkspaceIcon(icon)
		? WORKSPACE_ICONS[icon].defaultColor
		: NO_ICON_COLOR;
	const color = STATIC_BOARD_COLORS.find((c) => c.name === name);
	if (!color) throw new Error(`The palette has no ${name}.`);
	return color;
}

export function workspaceColor({
	icon,
	colorId,
}: WorkspaceAppearance): BoardColor {
	return (
		STATIC_BOARD_COLORS.find((c) => c.id === colorId) ??
		defaultWorkspaceColor(icon)
	);
}
