import type { BadgeProps } from "@chakra-ui/react";
import { Badge, Group, Icon } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import {
	useHasLiveStatus,
	WorkspaceLiveStatusIcon,
} from "@/components/ui/workspace/WorkspaceLiveStatusIcon";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import { getWorkspacePublicityMeta } from "@/lib/workspacePublicity";
import { useWorkspaceUserAccess } from "@/utils/hooks/useWorkspaceUserAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Other badge props (e.g. a `Group`'s position markers) reach the `Badge`. */
function WorkspacePlanPublicityBadge({
	workspace,
	showLabel,
	...rest
}: {
	workspace: Workspace;
	showLabel: boolean;
} & Omit<BadgeProps, "size">) {
	const locale = useAtomValue(LocaleAtom);
	const publicityMeta = getWorkspacePublicityMeta(workspace.publicity);
	const publicityLabel =
		translations[locale].publicity.badge[publicityMeta.labelKey];
	const PublicityIcon = publicityMeta.Icon;

	return (
		<Badge
			variant="subtle"
			colorPalette={publicityMeta.colorPalette}
			size="sm"
			flexShrink={0}
			title={publicityLabel}
			aria-label={publicityLabel}
			{...rest}
		>
			<Icon
				ms="-0.5"
				me={showLabel ? undefined : "-0.5"}
				size="sm"
				color="inherit"
			>
				<PublicityIcon />
			</Icon>
			{showLabel && publicityLabel}
		</Badge>
	);
}

/** Who can see a workspace and, when it is shared, what the viewer may do there. In words, for where there is room. */
export function WorkspaceStatusBadges({ workspace }: { workspace: Workspace }) {
	const { permission, isShared } = useWorkspaceUserAccess(workspace);

	const publicity = (
		<WorkspacePlanPublicityBadge workspace={workspace} showLabel />
	);
	if (!isShared || !permission) return publicity;

	return (
		<Group attached flexShrink={0}>
			{publicity}
			<WorkspacePermissionCard permission={permission} show="label" />
		</Group>
	);
}

/**
 * The same as one small badge, for one line: only shared workspaces show a permission, so it also says that the
 * workspace is shared. Other badge props (e.g. a `Group`'s position markers) reach the `Badge`.
 */
export function WorkspaceAccessBadge({
	workspace,
	showLabel = false,
	...rest
}: {
	workspace: Workspace;
	showLabel?: boolean;
} & Omit<BadgeProps, "size">) {
	const { permission, isShared } = useWorkspaceUserAccess(workspace);

	if (!isShared || !permission) {
		return (
			<WorkspacePlanPublicityBadge
				workspace={workspace}
				showLabel={showLabel}
				{...rest}
			/>
		);
	}
	return (
		<WorkspacePermissionCard
			permission={permission}
			show={showLabel ? "both" : "icon"}
			flexShrink={0}
			{...rest}
		/>
	);
}

/** On phones, where the top bar has no other place for who is online and whether the connection is up. */
export function WorkspaceLiveAccessBadge({
	workspace,
}: {
	workspace: Workspace;
}) {
	const hasLiveStatus = useHasLiveStatus(workspace);
	const access = <WorkspaceAccessBadge workspace={workspace} />;
	if (!hasLiveStatus) return access;

	return (
		<Group attached flexShrink={0}>
			<WorkspaceLiveStatusIcon workspace={workspace} />
			{access}
		</Group>
	);
}
