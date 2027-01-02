import { IconButton, Table } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { UserIdentityCells } from "@/components/settings/UserIdentityCells";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import { ConfirmActionDialog } from "@/components/ui/common/ConfirmActionDialog";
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
import { useCollaboratorPermissionMutation } from "@/utils/hooks/useWorkspaceAccessMutations";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function CollaboratorTableRow({
	access,
	onRemove,
	viewerPermission,
	isOwner,
	isRemoving,
	isActiveUser,
}: {
	access: WorkspaceAccess;
	onRemove: () => Promise<unknown>;
	viewerPermission: WorkspacePermission | undefined;
	isOwner: boolean;
	isRemoving: boolean;
	isActiveUser: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;
	const canChangeCollaborator = canChangeCollaboratorPermission(
		viewerPermission,
		access.permission,
	);
	const canRemove = isOwner && access.permission !== "owner";
	const permissionMutation = useCollaboratorPermissionMutation(access);
	const isSaving = permissionMutation.isPending;
	const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
	const displayName = resolveWorkspaceAccessDisplayName(access);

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
			<UserIdentityCells
				name={displayName}
				hexCode={access.avatarColor?.hexCode}
				isActiveUser={isActiveUser}
			/>
			<Table.Cell>
				{canChangeCollaborator ? (
					<PermissionSelector
						name={displayName}
						// What is being saved shows at once.
						value={isSaving ? permissionMutation.variables : access.permission}
						assignablePermissions={assignablePermissionsFor(viewerPermission)}
						isSaving={isSaving}
						disabled={isRemoving}
						onPick={(permission) => permissionMutation.mutate(permission)}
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
