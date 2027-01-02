import { Button, HStack, Icon, Skeleton, Text } from "@chakra-ui/react";
import { ChevronDown } from "lucide-react";
import {
	useWorkspaceChoice,
	WorkspaceMenu,
} from "@/components/ui/workspace/WorkspaceCombobox";
import { WorkspaceIconTile } from "@/components/ui/workspace/WorkspaceIconTile";
import { WorkspaceAccessBadge } from "@/components/ui/workspace/WorkspaceStatusBadges";

/**
 * Which workspace the workspace-specific settings are for, and a way to switch. In the settings menu, or `compact` in
 * the bar above a page on phones, where the menu is hidden.
 */
export function SettingsWorkspaceSelector({
	compact = false,
}: {
	compact?: boolean;
}) {
	const { workspaces, current, isPending, ariaLabel } = useWorkspaceChoice();

	if (isPending) {
		return (
			<Skeleton
				h={compact ? "5" : "10"}
				w={compact ? "24" : "full"}
				rounded="md"
			/>
		);
	}
	if (!workspaces?.length || !current) return null;

	const workspace = (
		<>
			<WorkspaceIconTile workspace={current} size={compact ? "xs" : "sm"} />
			<Text
				fontSize="sm"
				fontWeight="medium"
				textAlign="start"
				truncate
				flex={compact ? undefined : "1"}
				minW={0}
				title={current.name}
			>
				{current.name}
			</Text>
			{compact ? null : <WorkspaceAccessBadge workspace={current} />}
		</>
	);

	// Nothing to switch to.
	if (workspaces.length === 1) {
		return (
			<HStack gap="2" px="2" minH={compact ? undefined : "10"} minW={0}>
				{workspace}
			</HStack>
		);
	}

	return (
		<WorkspaceMenu
			workspaces={workspaces}
			current={current}
			placement="bottom-start"
		>
			{(isOpen) => (
				<Button
					variant="outline"
					size="sm"
					aria-label={ariaLabel}
					w={compact ? undefined : "full"}
					h={compact ? undefined : "10"}
					minW={0}
					maxW="full"
					px="2"
					gap="2"
					justifyContent="flex-start"
					color="fg"
				>
					{workspace}
					<Icon
						size="sm"
						flexShrink={0}
						color="fg.muted"
						transition="transform 0.1s ease"
						transform={isOpen ? "rotate(180deg)" : undefined}
					>
						<ChevronDown />
					</Icon>
				</Button>
			)}
		</WorkspaceMenu>
	);
}
