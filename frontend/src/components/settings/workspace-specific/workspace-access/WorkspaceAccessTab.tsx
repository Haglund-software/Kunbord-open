import { For, HStack, Table, Text, VStack } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { ActivityLoggedNotice } from "@/components/settings/workspace-specific/activity-log/ActivityLoggedNotice";
import { CollaboratorTableRow } from "@/components/settings/workspace-specific/workspace-access/CollaboratorTableRow";
import { LeaveWorkspaceButton } from "@/components/settings/workspace-specific/workspace-access/LeaveWorkspaceButton";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { WorkspacePermissions } from "@/lib/types/workspaceAccess";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import {
	canManageWorkspaceAccess,
	getUserPermission,
} from "@/lib/workspaceAccess";
import { userWorkspacesQuery, workspaceAccessQuery } from "@/queries";
import { useCurrentUserId } from "@/utils/hooks/useCurrentUserId";
import { useWorkspaceAccessMutations } from "@/utils/hooks/useWorkspaceAccessMutations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { WorkspaceAccessAtom } from "@/utils/jotai/WorkspaceAccessAtom";
import { WorkspacePermissionCard } from "./WorkspacePermissionCard";

/** Collaborators and their permissions; a section of the Members page, which handles private workspaces. */
export function WorkspaceAccessSection() {
	return <CollaboratorTable />;
}

function PermissionManager() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;

	return (
		<PreferenceCard title={t.legendTitle}>
			<VStack align="stretch" gap={3}>
				<For each={WorkspacePermissions}>
					{(item) => (
						<HStack key={item} align="start" gap={3}>
							<WorkspacePermissionCard permission={item} />
							<Text fontSize="sm" color="fg.muted">
								{t.permissionDescriptions[item]}
							</Text>
						</HStack>
					)}
				</For>
			</VStack>
		</PreferenceCard>
	);
}

function CollaboratorTable() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;
	const selectedWorkspace = useSelectedWorkspace();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const setWorkspaceAccessAtom = useSetAtom(WorkspaceAccessAtom);

	const { userId: currentUserId, isLoaded } = useCurrentUserId();

	const { isPending: workspacePending, isError: workspaceError } = useQuery(
		userWorkspacesQuery(true),
	);

	const {
		data: accessList,
		isPending: accessPending,
		isError: accessError,
	} = useQuery(workspaceAccessQuery(workspaceId, true));

	useEffect(() => {
		// sync the workspace access list to the jotai atom so that other components can use it
		setWorkspaceAccessAtom([...(accessList ?? [])]);
	}, [accessList, setWorkspaceAccessAtom]);

	// From the query, not the atom, which follows a render later: a saved permission would show its old value in between.
	const collaborators = accessList ?? [];
	const canManage = canManageWorkspaceAccess(currentUserId, collaborators);
	const viewerPermission = getUserPermission(currentUserId, collaborators);

	const { removeMutation, leaveMutation } = useWorkspaceAccessMutations({
		workspaceId,
		toasts: t.toasts,
		locale,
	});

	if (!isLoaded || workspacePending || (!!workspaceId && accessPending)) {
		return <SimpleLoader text={t.loading} />;
	}

	if (workspaceError || accessError) {
		return <Text color="fg.muted">{t.loadFailed}</Text>;
	}

	return (
		<VStack align="stretch" gap="4">
			<ActivityLoggedNotice />
			<PermissionManager />
			{!canManage ? (
				<Text color="fg.muted" fontSize="sm">
					{viewerPermission === "admin" ? t.adminHint : t.memberHint}
				</Text>
			) : null}
			{!canManage && selectedWorkspace ? (
				<PreferenceCard title={t.leave.title}>
					<VStack align="start" gap="3">
						<Text fontSize="sm" color="fg.muted">
							{t.leave.description}
						</Text>
						<LeaveWorkspaceButton
							workspaceName={selectedWorkspace.name}
							pending={leaveMutation.isPending}
							onLeave={() => leaveMutation.mutateAsync()}
						/>
					</VStack>
				</PreferenceCard>
			) : null}

			<PreferenceCard title={t.collaborators}>
				<Table.ScrollArea w="full" maxW="100%">
					<Table.Root rounded="sm" variant="outline" size="sm" w="full">
						<Table.Header>
							<Table.Row>
								<Table.ColumnHeader w="12" />
								<Table.ColumnHeader>{t.table.name}</Table.ColumnHeader>
								<Table.ColumnHeader>{t.table.permission}</Table.ColumnHeader>
								{canManage ? (
									<Table.ColumnHeader textAlign="end">
										{t.table.actions}
									</Table.ColumnHeader>
								) : null}
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{collaborators.length === 0 ? (
								<Table.Row>
									<Table.Cell
										colSpan={canManage ? 4 : 3}
										textAlign="center"
										py="8"
									>
										<Text fontSize="sm" color="fg.muted">
											{t.empty}
										</Text>
									</Table.Cell>
								</Table.Row>
							) : (
								collaborators.map((item) => (
									<CollaboratorTableRow
										isActiveUser={currentUserId === item.userId}
										key={item.userId}
										access={item}
										viewerPermission={viewerPermission}
										isOwner={canManage}
										isRemoving={
											removeMutation.isPending &&
											removeMutation.variables === item.userId
										}
										onRemove={() => removeMutation.mutateAsync(item.userId)}
									/>
								))
							)}
						</Table.Body>
					</Table.Root>
				</Table.ScrollArea>
			</PreferenceCard>
		</VStack>
	);
}
