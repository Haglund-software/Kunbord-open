import { useAtomValue } from "jotai";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import { SaveOnPickSelect } from "@/components/ui/settings/SaveOnPickSelect";
import { translations } from "@/i18n/translations";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** What a collaborator may do in the workspace. Picking another permission saves it. */
export function PermissionSelector({
	name,
	value,
	assignablePermissions,
	isSaving,
	disabled,
	onPick,
}: {
	/** The collaborator's name, for the select's accessible name. */
	name: string;
	value: WorkspacePermission;
	assignablePermissions: Array<WorkspacePermission>;
	isSaving: boolean;
	disabled: boolean;
	onPick: (permission: WorkspacePermission) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;

	return (
		<SaveOnPickSelect
			label={t.permissionSelectAriaLabel(name)}
			value={value}
			options={assignablePermissions.map((permission) => ({
				value: permission,
				label: t.permissions[permission],
			}))}
			renderValue={(permission) => (
				<WorkspacePermissionCard permission={permission} />
			)}
			isSaving={isSaving}
			disabled={disabled}
			onPick={onPick}
		/>
	);
}
