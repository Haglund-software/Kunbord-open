import { HStack, Stack, Text } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { WorkspaceIconTile } from "@/components/ui/workspace/WorkspaceIconTile";
import type { Workspace } from "@/lib/types/workspace";

/**
 * A workspace in a list of settings: its icon, its name, and under the name the badge that tells it apart from the
 * others in that list. `children` go below them.
 */
export function WorkspaceIdentity({
	workspace,
	badge,
	children,
}: {
	workspace: Pick<Workspace, "name" | "icon" | "colorId">;
	badge?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<HStack gap="3" flex="1" minW="0" align={children ? "start" : "center"}>
			<WorkspaceIconTile workspace={workspace} />
			<Stack gap="1" flex="1" minW="0">
				<Text
					fontSize="sm"
					fontWeight="medium"
					lineHeight="short"
					overflowWrap="anywhere"
				>
					{workspace.name}
				</Text>
				{badge ? (
					<HStack gap="2" rowGap="1" wrap="wrap">
						{badge}
					</HStack>
				) : null}
				{children}
			</Stack>
		</HStack>
	);
}
