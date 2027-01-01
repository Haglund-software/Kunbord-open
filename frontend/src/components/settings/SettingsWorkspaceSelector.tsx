import { Button, HStack, Icon, Skeleton, Text, VStack } from "@chakra-ui/react";
import { ChevronDown } from "lucide-react";
import {
	useWorkspaceChoice,
	WorkspaceMenu,
} from "@/components/ui/workspace/WorkspaceCombobox";
import { WorkspaceIconTile } from "@/components/ui/workspace/WorkspaceIconTile";
import { WorkspaceStatusBadges } from "@/components/ui/workspace/WorkspaceStatusBadges";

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
				h={compact ? "5" : "14"}
				w={compact ? "24" : "full"}
				rounded="md"
			/>
		);
	}
	if (!workspaces?.length || !current) return null;

	const workspace = compact ? (
		<>
			<WorkspaceIconTile workspace={current} size="xs" />
			<Text fontSize="sm" fontWeight="medium" truncate title={current.name}>
				{current.name}
			</Text>
		</>
	) : (
		<>
			<WorkspaceIconTile workspace={current} size="sm" />
			{/* The badges go below the name: next to it they leave no room for a long one. */}
			<VStack align="start" gap="1" flex="1" minW={0}>
				<Text
					fontSize="sm"
					fontWeight="medium"
					lineHeight="short"
					textAlign="start"
					lineClamp={2}
					overflowWrap="anywhere"
					title={current.name}
				>
					{current.name}
				</Text>
				<WorkspaceStatusBadges workspace={current} />
			</VStack>
		</>
	);

	// Nothing to switch to.
	if (workspaces.length === 1) {
		return (
			<HStack gap="2" px="2" py={compact ? "0" : "1.5"} minW={0}>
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
					h={compact ? undefined : "auto"}
					minW={0}
					maxW="full"
					px="2"
					py={compact ? undefined : "1.5"}
					gap="2"
					justifyContent="flex-start"
					whiteSpace="normal"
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
