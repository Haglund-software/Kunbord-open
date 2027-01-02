import type { BadgeProps } from "@chakra-ui/react";
import { Badge, Icon } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import type { LucideIcon } from "lucide-react";
import { Archive, Crown, Eye, Pencil, ShieldCheck } from "lucide-react";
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

const permissionIcon: Record<WorkspacePermission, LucideIcon> = {
	read: Eye,
	edit: Pencil,
	delete: Archive,
	admin: ShieldCheck,
	owner: Crown,
};

/** Other badge props (e.g. a `Group`'s position markers) reach the `Badge`. */
export function WorkspacePermissionCard({
	permission,
	show = "both",
	...rest
}: {
	permission: WorkspacePermission;
	/** Only the icon where there is little room, and only the word next to another icon. */
	show?: "both" | "icon" | "label";
} & Omit<BadgeProps, "size">) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;
	const label = t.permissions[permission];
	const description = t.permissionDescriptions[permission];
	const PermissionIcon = permissionIcon[permission];

	return (
		<Badge
			variant="solid"
			size="sm"
			colorPalette={permissionColor[permission]}
			title={show === "icon" ? label : description}
			aria-label={label}
			{...rest}
		>
			{show !== "label" && (
				<Icon
					ms="-0.5"
					me={show === "icon" ? "-0.5" : undefined}
					size="sm"
					color="inherit"
				>
					<PermissionIcon />
				</Icon>
			)}
			{show !== "icon" && label}
		</Badge>
	);
}
