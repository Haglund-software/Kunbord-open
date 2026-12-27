import { useAtomValue } from "jotai";
import type { LucideIcon } from "lucide-react";
import { Archive, Flag, Tag, UserRound } from "lucide-react";
import { translations } from "@/i18n/translations";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { useWorkspaceItemAccess } from "@/utils/hooks/useWorkspaceItemAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { MultiselectAction } from "@/utils/jotai/Multiselect";

export interface MultiselectActionButton {
	action: MultiselectAction;
	icon: LucideIcon;
	label: string;
}

/** Bulk actions the current user can run. Assignee needs a shared workspace, archive needs delete access. */
export function useMultiselectActionButtons(): Array<MultiselectActionButton> {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.multiselect;
	const { canDeleteItems } = useWorkspaceItemAccess();
	const { isShared } = useSharedWorkspaceCollaborators();

	const buttons: Array<MultiselectActionButton> = [
		{ action: "category", icon: Tag, label: t.category },
		{ action: "priority", icon: Flag, label: t.priority },
	];
	if (isShared) {
		buttons.push({ action: "assignee", icon: UserRound, label: t.assignee });
	}
	if (canDeleteItems) {
		buttons.push({ action: "archive", icon: Archive, label: t.archive });
	}
	return buttons;
}
