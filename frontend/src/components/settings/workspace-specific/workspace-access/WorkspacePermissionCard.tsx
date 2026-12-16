import type { BadgeProps } from "@chakra-ui/react";
import { Badge } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

const permissionColor: Record<WorkspacePermission, string> = {
	read: "gray",
	edit: "blue",
	delete: "purple",
	admin: "pink",
	owner: "red",
};

/** Other badge props (e.g. a `Group`'s position markers) reach the `Badge`. */
export function WorkspacePermissionCard({
	permission,
	size = "sm",
	...rest
}: {
	permission: WorkspacePermission;
} & BadgeProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;
	const label = t.permissions[permission];
	const description = t.permissionDescriptions[permission];

	return (
		<Badge
			variant="solid"
			size={size}
			colorPalette={permissionColor[permission]}
			title={description}
			aria-label={label}
			{...rest}
		>
			{label}
		</Badge>
	);
}
