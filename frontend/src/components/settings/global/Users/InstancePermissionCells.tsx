import { Skeleton, Table } from "@chakra-ui/react";
import { useMutation } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { SaveOnChangeSwitch } from "@/components/ui/settings/SaveOnChangeSwitch";
import { translations } from "@/i18n/translations";
import type { InstancePermissions } from "@/lib/types/instance";
import { updateInstancePermissionsMutation } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** The cells of a person's row with what they may do on the whole Kunbord. Each switch saves at once. */
export function InstancePermissionCells({
	name,
	permissions,
	isLoading,
}: {
	/** The person's name, for the switches' accessible names. */
	name: string;
	/** Missing while loading, and for an account made since the list was loaded. */
	permissions: InstancePermissions | undefined;
	isLoading: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;
	const { mutate, isPending, variables } = useMutation({
		...updateInstancePermissionsMutation,
		onSuccess: async (...args) => {
			await updateInstancePermissionsMutation.onSuccess?.(...args);
			successToast(t.permissionUpdated);
		},
		onError: () => errorToast(t.saveFailed, t.saveFailedDescription, locale),
	});

	if (!permissions) {
		return (
			<Table.Cell colSpan={2}>
				{isLoading ? <Skeleton h="5" w="9" /> : null}
			</Table.Cell>
		);
	}

	// What is being saved shows at once.
	const shown = isPending ? { ...permissions, ...variables } : permissions;
	const { userId, canChange } = permissions;

	return (
		<>
			<Table.Cell>
				<SaveOnChangeSwitch
					label={t.aiAriaLabel(name)}
					checked={shown.canUseAi}
					isSaving={isPending}
					disabled={!canChange}
					onChange={(canUseAi) => mutate({ userId, canUseAi })}
				/>
			</Table.Cell>
			<Table.Cell>
				<SaveOnChangeSwitch
					label={t.createWorkspacesAriaLabel(name)}
					checked={shown.canCreateWorkspaces}
					isSaving={isPending}
					disabled={!canChange}
					onChange={(canCreateWorkspaces) =>
						mutate({ userId, canCreateWorkspaces })
					}
				/>
			</Table.Cell>
		</>
	);
}
