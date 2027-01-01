import type { BadgeProps } from "@chakra-ui/react";
import { Badge, Group, HStack, Icon, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import { WorkspaceLiveStatusIcon } from "@/components/ui/workspace/WorkspaceLiveStatusIcon";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import {
	getWorkspacePublicityMeta,
	isSharedWorkspace,
} from "@/lib/workspacePublicity";
import { useWorkspaceUserAccess } from "@/utils/hooks/useWorkspaceUserAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

type BadgeSize = "xs" | "sm";

/** Other badge props (e.g. a `Group`'s position markers) reach the `Badge`. */
function WorkspacePlanPublicityBadge({
	workspace,
	size = "xs",
	showLabel,
	...rest
}: {
	workspace: Workspace;
	size?: BadgeSize;
	showLabel: boolean;
} & Omit<BadgeProps, "size">) {
	const locale = useAtomValue(LocaleAtom);
	const publicityMeta = getWorkspacePublicityMeta(workspace.publicity);
	const hasLabel = showLabel || !isSharedWorkspace(workspace.publicity);
	const publicityLabel =
		translations[locale].publicity.badge[publicityMeta.labelKey];
	const PublicityIcon = publicityMeta.Icon;

	return (
		<Badge
			variant="subtle"
			colorPalette={publicityMeta.colorPalette}
			size={size}
			fontSize="small"
			fontWeight="medium"
			flexShrink={0}
			title={publicityLabel}
			aria-label={publicityLabel}
			{...rest}
		>
			<Icon mx="-0.5" size="sm" color="inherit">
				<PublicityIcon />
			</Icon>
			{hasLabel && (
				<Text ml="1" fontSize="xs" whiteSpace="nowrap">
					{publicityLabel}
				</Text>
			)}
		</Badge>
	);
}

/**
 * Every place a workspace's badges are shown: publicity, with the viewer's
 * permission attached once it is known (shared workspaces only).
 */
export function WorkspaceStatusBadges({
	workspace,
	size = "xs",
	liveStatus = false,
	showLabel = false,
}: {
	workspace: Workspace;
	size?: BadgeSize;
	/** Mobile: swap the shared badge for the live presence / connection icon. */
	liveStatus?: boolean;
	/** Where there is room: "Shared" in words too, not only its icon. */
	showLabel?: boolean;
}) {
	const { permission, isShared, isAccessPending } =
		useWorkspaceUserAccess(workspace);

	const publicity = (
		<WorkspacePlanPublicityBadge
			workspace={workspace}
			size={size}
			showLabel={showLabel}
		/>
	);
	const lead = liveStatus ? (
		<WorkspaceLiveStatusIcon workspace={workspace} fallback={publicity} />
	) : (
		publicity
	);
	const role =
		isShared && !isAccessPending && permission ? (
			<WorkspacePermissionCard permission={permission} size={size} />
		) : null;

	return (
		<HStack gap="1" flexShrink={0}>
			{role ? (
				<Group attached>
					{lead}
					{role}
				</Group>
			) : (
				lead
			)}
		</HStack>
	);
}
