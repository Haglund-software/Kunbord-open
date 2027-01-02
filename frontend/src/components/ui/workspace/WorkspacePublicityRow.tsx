import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { useState } from "react";
import { setWorkspacePublicity } from "@/api";
import { toaster } from "@/components/ui/common/toaster";
import { ConfirmAttributeDialog } from "@/components/ui/workspace/ConfirmAttributeDialog";
import { WorkspaceCardSelect } from "@/components/ui/workspace/WorkspaceCardSelect";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import { WorkspacePublicity } from "@/lib/types/workspace";
import type { NormalizedWorkspacePublicity } from "@/lib/workspacePublicity";
import {
	canMakeWorkspacePrivate,
	getWorkspacePublicityMeta,
	isWorkspaceHasMembersError,
	normalizeWorkspacePublicity,
	toWorkspacePublicity,
} from "@/lib/workspacePublicity";
import { mergeWorkspaceInCache, queryKeys } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

function errorToast(title: string, description?: string) {
	toaster.create({ title, description, type: "error", closable: true });
}

function successToast(title: string, description?: string) {
	toaster.create({ title, description, type: "success", closable: true });
}

/** Only for the workspace's owner. */
export function WorkspacePublicityRow({ workspace }: { workspace: Workspace }) {
	const queryClient = useQueryClient();
	const [pendingPublicity, setPendingPublicity] =
		useState<NormalizedWorkspacePublicity | null>(null);
	const locale = useAtom(LocaleAtom)[0];
	const t = translations[locale].publicity;
	const current = normalizeWorkspacePublicity(workspace.publicity);
	const privateMeta = getWorkspacePublicityMeta(WorkspacePublicity.private);
	const sharedMeta = getWorkspacePublicityMeta(WorkspacePublicity.shared);
	const privateBlocked = !canMakeWorkspacePrivate(workspace);

	const mutation = useMutation({
		mutationFn: async (publicity: WorkspacePublicity) => {
			return setWorkspacePublicity(workspace.id, publicity);
		},
		onSuccess: (result) => {
			mergeWorkspaceInCache(queryClient, workspace.id, {
				publicity: result.publicity,
			});
			// invalidate the workspaceAccess - queryKey: queryKeys.workspaceAccess(workspaceId)
			queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceAccess(workspace.id),
			});
			// Going private clears the invites on the server.
			queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceInvites(workspace.id),
			});
			const shared = normalizeWorkspacePublicity(result.publicity) === "shared";
			successToast(shared ? t.toasts.shared : t.toasts.private, result.name);
			setPendingPublicity(null);
			mutation.reset();
		},
		onError: async (error) => {
			if (await isWorkspaceHasMembersError(error)) {
				errorToast(t.toasts.hasMembers, t.privateBlockedHint);
				// Our member count was stale; refetch so the private option is disabled.
				queryClient.invalidateQueries({
					queryKey: queryKeys.workspaceAccess(workspace.id),
				});
				queryClient.invalidateQueries({ queryKey: queryKeys.userWorkspaces });
			} else {
				errorToast(t.toasts.changeFailed, t.toasts.tryAgain);
			}
			setPendingPublicity(null);
			mutation.reset();
		},
	});

	const handleConfirm = () => {
		if (pendingPublicity == null) return;
		mutation.mutate(toWorkspacePublicity(pendingPublicity));
	};

	const isShare = pendingPublicity === "shared";
	const dialog = isShare ? t.shareDialog : t.makePrivateDialog;

	return (
		<>
			<WorkspaceCardSelect
				label={t.badge.label}
				description={t.description}
				value={current}
				disabled={mutation.isPending}
				onRequestChange={setPendingPublicity}
				options={[
					{
						value: "private",
						label: t.badge.private,
						description: t.optionDescriptions.private,
						Icon: privateMeta.Icon,
						disabled: privateBlocked,
						disabledTooltip: privateBlocked ? t.privateBlockedHint : undefined,
					},
					{
						value: "shared",
						label: t.badge.shared,
						description: t.optionDescriptions.shared,
						Icon: sharedMeta.Icon,
					},
				]}
			/>
			<ConfirmAttributeDialog
				open={pendingPublicity != null}
				onClose={() => {
					if (!mutation.isPending) setPendingPublicity(null);
				}}
				title={dialog.title(workspace.name)}
				body={dialog.body}
				confirmLabel={dialog.confirm}
				cancelLabel={dialog.cancel}
				intent={isShare ? "share" : "destructive"}
				isPending={mutation.isPending}
				onConfirm={handleConfirm}
			/>
		</>
	);
}
