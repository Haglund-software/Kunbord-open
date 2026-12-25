import { Button, Flex } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Eraser } from "lucide-react";
import { AssigneePicker } from "@/components/ui/board/AssigneePicker";
import { CategoryPicker } from "@/components/ui/board/CategoryPicker";
import { PriorityPicker } from "@/components/ui/board/PriorityPicker";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import { useBoardActions } from "@/lib/hooks/useBoardActions";
import type { Item } from "@/lib/types/item";
import { LocaleAtom } from "@/utils/jotai/Locale";
import type { MultiselectAction } from "@/utils/jotai/Multiselect";
import { useBoardSettings } from "../BoardSettings";

/** Returns the value every item shares, or undefined when they differ. */
function sharedValue<T>(values: Array<T>): T | undefined {
	if (values.length === 0) return undefined;
	return values.every((v) => v === values[0]) ? values[0] : undefined;
}

interface PickerProps {
	items: Array<Item>;
	itemIds: ReadonlySet<string>;
	/** Called once a value is picked. The change itself goes on. */
	onPicked: () => void;
}

interface BulkChangePickerProps extends PickerProps {
	action: Exclude<MultiselectAction, "archive">;
}

/** Picks a category, priority or assignee for every selected item. */
export function BulkChangePicker({ action, ...props }: BulkChangePickerProps) {
	switch (action) {
		case "category":
			return <BulkCategoryPicker {...props} />;
		case "priority":
			return <BulkPriorityPicker {...props} />;
		case "assignee":
			return <BulkAssigneePicker {...props} />;
	}
}

function BulkCategoryPicker({ items, itemIds, onPicked }: PickerProps) {
	const { categories } = useBoardSettings();
	const { bulkChangeCategory } = useBoardActions();

	return (
		<CategoryPicker
			categories={categories}
			boardColors={STATIC_BOARD_COLORS}
			currentCategoryId={sharedValue(items.map((item) => item.categoryId))}
			onSelect={(categoryId) => {
				void bulkChangeCategory(itemIds, categoryId);
				onPicked();
			}}
		/>
	);
}

function BulkPriorityPicker({ items, itemIds, onPicked }: PickerProps) {
	const { bulkChangePriority } = useBoardActions();

	return (
		<PriorityPicker
			value={sharedValue(items.map((item) => item.priority)) ?? null}
			onChange={(priority) => {
				void bulkChangePriority(itemIds, priority);
				onPicked();
			}}
		/>
	);
}

function BulkAssigneePicker({ items, itemIds, onPicked }: PickerProps) {
	const locale = useAtomValue(LocaleAtom);
	const { collaborators, collaboratorsPending } = useBoardSettings();
	const { bulkChangeAssignee } = useBoardActions();

	const assigneeIds = items.map((item) => item.assigneeUserId);
	const shared = sharedValue(assigneeIds);
	// The picker itself unassigns only an assignee the items share.
	const isMixed =
		shared === undefined && assigneeIds.some((userId) => userId != null);

	const assign = (userId: string | null) => {
		void bulkChangeAssignee(itemIds, userId);
		onPicked();
	};

	return (
		<Flex direction="column" gap="2">
			{isMixed && (
				<Button
					size="sm"
					variant="outline"
					color="fg"
					onClick={() => assign(null)}
				>
					<Eraser />
					{translations[locale].item.assignee.unassign}
				</Button>
			)}
			<AssigneePicker
				collaborators={collaborators}
				assigneeUserId={shared ?? null}
				isPending={collaboratorsPending}
				onSelect={assign}
			/>
		</Flex>
	);
}
