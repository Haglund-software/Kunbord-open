import { Badge } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import type { InstanceRole } from "@/api/auth";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

const roleColor: Record<InstanceRole, string> = {
	Owner: "red",
	Admin: "pink",
	Member: "gray",
};

/** A role on the whole Kunbord; a role in one workspace is a `WorkspacePermissionCard`. */
export function InstanceRoleBadge({ role }: { role: InstanceRole }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;

	return (
		<Badge
			variant="solid"
			size="sm"
			colorPalette={roleColor[role]}
			title={t.roleDescriptions[role]}
		>
			{t.roles[role]}
		</Badge>
	);
}
