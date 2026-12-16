import type { Locale } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import { normalizeWorkspacePublicity } from "@/lib/workspacePublicity";

export function getWorkspaceStatusAriaLabel(
	workspace: Workspace,
	locale: Locale,
	options?: {
		namePrefix?: string;
		permission?: WorkspacePermission;
	},
): string {
	const publicityKey = normalizeWorkspacePublicity(workspace.publicity);
	const publicityLabel = translations[locale].publicity.badge[publicityKey];
	const permissionLabel = options?.permission
		? translations[locale].settings.workspaceAccess.permissions[
				options.permission
			]
		: undefined;

	return [options?.namePrefix, publicityLabel, permissionLabel]
		.filter(Boolean)
		.join(", ");
}
