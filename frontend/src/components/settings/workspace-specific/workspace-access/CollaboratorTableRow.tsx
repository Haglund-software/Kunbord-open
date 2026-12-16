import { Badge, HStack, IconButton, Table, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { ConfirmActionDialog } from "@/components/ui/common/ConfirmActionDialog";
import { Tooltip } from "@/components/ui/common/tooltip";
import { PermissionSelector } from "@/components/ui/settings/PermissionSelector";
import { translations } from "@/i18n/translations";
import type {
	WorkspaceAccess,
	WorkspacePermission,
} from "@/lib/types/workspaceAccess";
import { resolveWorkspaceAccessDisplayName } from "@/lib/userDisplay";
import {
	assignablePermissionsFor,
	canChangeCollaboratorPermission,
} from "@/lib/workspaceAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function CollaboratorTableRow({
	access,
	onRemove,
	onUpdatePermission,
	viewerPermission,
	isOwner,
	isRemoving,
	isSavingPermission,
	isActiveUser,
}: {
	access: WorkspaceAccess;
	onRemove: () => Promise<unknown>;
	onUpdatePermission: (permission: WorkspacePermission) => Promise<unknown>;
	viewerPermission: WorkspacePermission | undefined;
	isOwner: boolean;
	isRemoving: boolean;
	isSavingPermission: boolean;
	isActiveUser: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;
	const canChangeCollaborator = canChangeCollaboratorPermission(
		viewerPermission,
		access.permission,
	);
	const canRemove = isOwner && access.permission !== "owner";
	const [permission, setPermission] = useState(access.permission);
	const [pendingSave, setPendingSave] = useState<WorkspacePermission | null>(
		null,
	);
	const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
	const serverPermissionRef = useRef(access.permission);
	const displayName = resolveWorkspaceAccessDisplayName(access);
	const isSaving = isSavingPermission || pendingSave !== null;

	useEffect(() => {
		const previousServerPermission = serverPermissionRef.current;
		serverPermissionRef.current = access.permission;
		if (pendingSave) {
			if (access.permission === pendingSave) setPendingSave(null);
			return;
		}
		setPermission((draft) =>
			draft === previousServerPermission ? access.permission : draft,
		);
	}, [access.permission, pendingSave]);

	async function handleSave() {
		if (pendingSave || isRemoving) return;
		const next = permission;
		setPendingSave(next);
		try {
			await onUpdatePermission(next);
		} catch {
			setPendingSave(null);
		}
	}

	async function handleConfirmRemove() {
		try {
			await onRemove();
			setConfirmRemoveOpen(false);
		} catch {
			// The mutation shows the error toast; keep the dialog open to retry.
		}
	}

	return (
		<Table.Row>
			<Table.Cell w="12">
				<CollaboratorAvatar
					avatarUrl={undefined}
					name={displayName}
					hexCode={access.avatarColor?.hexCode}
				/>
			</Table.Cell>
			<Table.Cell maxW="16rem" overflow="hidden">
				<HStack gap="2" minW="0">
					<Tooltip
						content={displayName}
						disabled={!displayName}
						openDelay={300}
						showArrow
						contentProps={{ maxW: "20rem" }}
					>
						<Text fontSize="sm" fontWeight="medium" truncate>
							{displayName}
						</Text>
					</Tooltip>
					{isActiveUser && (
						<Badge
							colorPalette={"green"}
							size="sm"
							variant="subtle"
							flexShrink={0}
						>
							{t.you}
						</Badge>
					)}
				</HStack>
			</Table.Cell>
			<Table.Cell>
				{canChangeCollaborator ? (
					<PermissionSelector
						value={permission}
						savedPermission={access.permission}
						assignablePermissions={assignablePermissionsFor(viewerPermission)}
						isSaving={isSaving}
						isRemoving={isRemoving}
						onValueChange={setPermission}
						onSave={() => {
							void handleSave();
						}}
					/>
				) : (
					<WorkspacePermissionCard permission={access.permission} />
				)}
			</Table.Cell>
			{isOwner ? (
				<Table.Cell textAlign="end">
					{canRemove ? (
						<>
							<IconButton
								aria-label={t.removeAriaLabel}
								variant="ghost"
								size="sm"
								colorPalette="red"
								disabled={isRemoving || isSaving}
								onClick={() => setConfirmRemoveOpen(true)}
							>
								<Trash2 />
							</IconButton>
							<ConfirmActionDialog
								open={confirmRemoveOpen}
								title={t.removeConfirm.title(displayName)}
								body={t.removeConfirm.body}
								confirmLabel={t.removeConfirm.action}
								cancelLabel={t.cancel}
								pending={isRemoving}
								onConfirm={() => {
									void handleConfirmRemove();
								}}
								onClose={() => setConfirmRemoveOpen(false)}
							/>
						</>
					) : null}
				</Table.Cell>
			) : null}
		</Table.Row>
	);
}
