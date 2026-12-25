import { Flex } from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import { Checkbox } from "@chakra-ui/react/checkbox";
import { Text } from "@chakra-ui/react/text";
import { ColorDotChip, ItemPriorityChip } from "@/components/item/ItemChips";
import { ItemMenu } from "@/components/item/ItemMenu";
import { ItemAssigneeChip } from "@/components/ui/board/AssigneePicker";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import type { Item } from "@/lib/types/item";
import { Priorities } from "@/lib/types/item";
import { useBoardSettings } from "../BoardSettings";

/** A card's check box, while multiselect is on. */
export interface CardSelection {
	isChecked: boolean;
	toggle: () => void;
}

interface KanbanCardContentProps {
	item: Item;
	color: string;
	selection: CardSelection | undefined;
}

/** What a card shows: shared by the card in the list and its drag preview. */
export function KanbanCardContent({
	item,
	color,
	selection,
}: KanbanCardContentProps) {
	const { categories, isSharedWorkspace, collaborators, collaboratorsPending } =
		useBoardSettings();
	const category = categories.find((c) => c.id === item.categoryId);
	const categoryColor = STATIC_BOARD_COLORS.find(
		(c) => c.id === category?.colorTagId,
	);
	const showPriority = item.priority !== Priorities.None;
	const showAssignee =
		isSharedWorkspace &&
		(item.assigneeUserId != null || item.assigneeIsFormer === true);

	return (
		<>
			{selection ? (
				// The card toggles too; stop the click so it doesn't toggle twice.
				<Box float="right" m="1" onClick={(event) => event.stopPropagation()}>
					<Checkbox.Root
						checked={selection.isChecked}
						onCheckedChange={selection.toggle}
						size="lg"
						colorPalette={color}
						variant="outline"
					>
						<Checkbox.HiddenInput />
						<Checkbox.Control>
							<Checkbox.Indicator />
						</Checkbox.Control>
						<Checkbox.Label />
					</Checkbox.Root>
				</Box>
			) : (
				<ItemMenu
					boardId={item.boardId}
					itemId={item.id}
					categories={categories}
				/>
			)}
			<Text
				textWrap="stable"
				lineHeight="tall"
				fontWeight="medium"
				fontSize="clamp(0.8125rem, 0.7128rem + 0.3191vw, 1rem);"
			>
				{item.name}
			</Text>
			{item.description && (
				<Text
					color="fg/85"
					fontSize="clamp(0.75rem, 0.6503rem + 0.3191vw, 0.9375rem);"
					mt={1}
					lineHeight="tall"
					textWrap="stable"
				>
					{item.description}
				</Text>
			)}
			{(showPriority || category || showAssignee) && (
				<Flex pt="2" mt={2} gap={1} wrap="wrap" align="center" w="full">
					{showPriority && <ItemPriorityChip itemPriority={item.priority} />}
					{category && (
						<ColorDotChip
							name={category.name}
							hexCode={categoryColor?.hexCode}
						/>
					)}
					{showAssignee && (
						<ItemAssigneeChip
							color={color}
							assigneeUserId={item.assigneeUserId}
							isFormer={item.assigneeIsFormer}
							collaborators={collaborators}
							accessPending={collaboratorsPending}
						/>
					)}
				</Flex>
			)}
		</>
	);
}
