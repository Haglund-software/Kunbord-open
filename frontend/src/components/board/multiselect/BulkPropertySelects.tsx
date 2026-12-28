import type { SystemStyleObject } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import type { LucideIcon } from "lucide-react";
import { Flag, Tag, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import type { CustomSelectTrigger } from "@/components/item/ItemPropertySelects";
import {
	AssigneeSelect,
	CategorySelect,
	PrioritySelect,
} from "@/components/item/ItemPropertySelects";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { categoriesQuery } from "@/queries";
import { useSelectedItems } from "@/utils/hooks/useMultiselectMode";
import { useSharedWorkspaceCollaborators } from "@/utils/hooks/useSharedWorkspaceCollaborators";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Returns the value every item shares, or undefined when they differ. */
function sharedValue<T>(values: Array<T>): T | undefined {
	return values.every((value) => value === values[0]) ? values[0] : undefined;
}

export interface BulkPropertyTrigger {
	icon: LucideIcon;
	label: string;
	/** The value the selected items share, or null when they differ or have none. */
	value: ReactNode | null;
}

/**
 * The selects from the item dialogs, for every selected item at once: category,
 * priority and, in a shared workspace, assignee. Picking a value saves it.
 * The toolbar and the mobile dock each bring their own trigger.
 */
export function BulkPropertySelects({
	renderTrigger,
	css,
}: {
	/** Renders a `Select.Trigger` for one property. */
	renderTrigger: (property: BulkPropertyTrigger) => ReactNode;
	/** Sizes each select. */
	css?: SystemStyleObject;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item;
	const { isSignedIn } = useAuth();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom);
	const { data: categories = [] } = useQuery(
		categoriesQuery(workspaceId, isSignedIn === true),
	);
	const { isShared, collaborators, isPending } =
		useSharedWorkspaceCollaborators();
	const { bulkChangeCategory, bulkChangePriority, bulkChangeAssignee } =
		useBoardActions();

	const items = useSelectedItems();
	const itemIds = new Set(items.map((item) => item.id));
	const disabled = items.length === 0;
	// Someone who left has no id here, so those items only look unassigned.
	const hasFormerAssignee = items.some((item) => item.assigneeIsFormer);

	const trigger = (icon: LucideIcon, label: string): CustomSelectTrigger => ({
		css,
		render: (value) => renderTrigger({ icon, label, value }),
	});

	return (
		<>
			<CategorySelect
				categories={categories}
				value={sharedValue(items.map((item) => item.categoryId))}
				disabled={disabled}
				trigger={trigger(Tag, t.category.heading)}
				onChange={(categoryId) => void bulkChangeCategory(itemIds, categoryId)}
			/>
			<PrioritySelect
				value={sharedValue(items.map((item) => item.priority))}
				disabled={disabled}
				trigger={trigger(Flag, t.priority.heading)}
				onChange={(priority) => void bulkChangePriority(itemIds, priority)}
			/>
			{isShared && (
				<AssigneeSelect
					collaborators={collaborators}
					collaboratorsPending={isPending}
					value={
						hasFormerAssignee
							? undefined
							: sharedValue(items.map((item) => item.assigneeUserId))
					}
					disabled={disabled}
					trigger={trigger(UserRound, t.assignee.heading)}
					onChange={(userId) => void bulkChangeAssignee(itemIds, userId)}
				/>
			)}
		</>
	);
}
