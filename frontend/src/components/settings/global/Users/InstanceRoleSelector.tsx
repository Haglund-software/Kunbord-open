import { useMutation } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { SaveOnPickSelect } from "@/components/ui/settings/SaveOnPickSelect";
import { translations } from "@/i18n/translations";
import type { AssignableInstanceRole } from "@/lib/types/instance";
import { setInstanceRoleMutation } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { InstanceRoleBadge } from "./InstanceRoleBadge";

const ASSIGNABLE_ROLES: ReadonlyArray<AssignableInstanceRole> = [
	"Member",
	"Admin",
];

/** Makes someone Admin or a User again, for the Owner. Picking the other role saves it. */
export function InstanceRoleSelector({
	userId,
	name,
	savedRole,
}: {
	userId: string;
	/** The person's name, for the select's accessible name. */
	name: string;
	savedRole: AssignableInstanceRole;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;
	const mutation = useMutation({
		...setInstanceRoleMutation,
		onSuccess: async (...args) => {
			await setInstanceRoleMutation.onSuccess?.(...args);
			successToast(t.roleUpdated);
		},
		onError: () => errorToast(t.saveFailed, t.saveFailedDescription, locale),
	});

	return (
		<SaveOnPickSelect
			label={t.roleSelectAriaLabel(name)}
			// What is being saved shows at once, and until the lists are refetched, so the old role doesn't show in between.
			value={mutation.isPending ? mutation.variables.role : savedRole}
			options={ASSIGNABLE_ROLES.map((role) => ({
				value: role,
				label: t.roles[role],
			}))}
			renderValue={(role) => <InstanceRoleBadge role={role} />}
			isSaving={mutation.isPending}
			onPick={(role) => mutation.mutate({ userId, role })}
		/>
	);
}
