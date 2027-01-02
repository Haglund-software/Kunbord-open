import { Center } from "@chakra-ui/react";
import { readableTextColor } from "@/lib/readableTextColor";
import type { Workspace } from "@/lib/types/workspace";
import {
	isWorkspaceIcon,
	WORKSPACE_ICONS,
	workspaceColor,
} from "@/lib/workspace/workspaceAppearance";

const SIZES = {
	xs: { boxSize: "5", fontSize: "xs", icon: 14, rounded: "sm" },
	sm: { boxSize: "7", fontSize: "sm", icon: 18, rounded: "md" },
	md: { boxSize: "9", fontSize: "md", icon: 22, rounded: "md" },
	lg: { boxSize: "16", fontSize: "3xl", icon: 38, rounded: "xl" },
} as const;

function firstLetter(name: string) {
	return Array.from(name.trim())[0]?.toLocaleUpperCase();
}

/**
 * A workspace's icon on its colour, or the first letter of its name when it has
 * no icon. The colour fills the tile because several are too light for a thin
 * icon to show on a white page. Hidden from screen readers: the name is always
 * next to it.
 */
export function WorkspaceIconTile({
	workspace: { name, icon = null, colorId = null },
	size = "md",
}: {
	workspace: Pick<Workspace, "name" | "icon" | "colorId">;
	size?: keyof typeof SIZES;
}) {
	const { hexCode } = workspaceColor({ icon, colorId });
	const dimensions = SIZES[size];
	const Icon = isWorkspaceIcon(icon) ? WORKSPACE_ICONS[icon].Icon : null;

	return (
		<Center
			as="span"
			aria-hidden="true"
			flexShrink={0}
			boxSize={dimensions.boxSize}
			rounded={dimensions.rounded}
			bg={hexCode}
			color={readableTextColor(hexCode)}
			fontSize={dimensions.fontSize}
			fontWeight="semibold"
			lineHeight="1"
			userSelect="none"
			css={{ forcedColorAdjust: "none" }}
		>
			{Icon ? <Icon size={dimensions.icon} /> : firstLetter(name)}
		</Center>
	);
}
