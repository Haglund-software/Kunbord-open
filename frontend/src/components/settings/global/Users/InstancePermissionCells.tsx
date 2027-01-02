import { Skeleton, Switch, Table } from "@chakra-ui/react";
import { useMutation } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { errorToast, successToast } from "@/components/ui/common/toaster";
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
	const disabled = !permissions.canChange || isPending;
	const { userId } = permissions;

	return (
		<>
			<Table.Cell>
				<PermissionSwitch
					label={t.aiAriaLabel(name)}
					checked={shown.canUseAi}
					disabled={disabled}
					onChange={(canUseAi) => mutate({ userId, canUseAi })}
				/>
			</Table.Cell>
			<Table.Cell>
				<PermissionSwitch
					label={t.createWorkspacesAriaLabel(name)}
					checked={shown.canCreateWorkspaces}
					disabled={disabled}
					onChange={(canCreateWorkspaces) =>
						mutate({ userId, canCreateWorkspaces })
					}
				/>
			</Table.Cell>
		</>
	);
}

function PermissionSwitch({
	label,
	checked,
	disabled,
	onChange,
}: {
	label: string;
	checked: boolean;
	disabled: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<Switch.Root
			size="md"
			checked={checked}
			disabled={disabled}
			onCheckedChange={(e) => onChange(e.checked)}
		>
			<Switch.HiddenInput aria-label={label} />
			<Switch.Control>
				<Switch.Thumb />
			</Switch.Control>
		</Switch.Root>
	);
}
