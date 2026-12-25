import { Box } from "@chakra-ui/react/box";
import type {
	DroppableProvided,
	DroppableStateSnapshot,
} from "@hello-pangea/dnd";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import { useBoard } from "@/lib/hooks/boardsStore";
import { CardDensity } from "@/lib/types/workspaceSettings";
import { cardInteraction } from "@/lib/utils/boardDrop";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useBoardMultiselect, useBoardSettings } from "../BoardSettings";
import { KanbanCard } from "../card/KanbanCard";
import { useIsBoardSearchOpen } from "../state/boardSearch";
import { useVisibleItems } from "../state/visibleItems";
import { ColumnMessage } from "./ColumnMessage";

const LIST_DENSITY_STYLES = {
	[CardDensity.Compact]: { p: 0, me: -2, ms: -2 },
	[CardDensity.Default]: { p: 0.5, me: -1, ms: -1 },
	[CardDensity.Comfortable]: { p: 2, me: 0, ms: 0 },
};

interface ColumnItemsProps {
	boardId: string;
	provided: DroppableProvided;
	snapshot: DroppableStateSnapshot;
}

/** A board's visible cards, in the list they are dragged from and dropped on. */
export function ColumnItems({ boardId, provided, snapshot }: ColumnItemsProps) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;

	const board = useBoard(boardId);
	const visibleItems = useVisibleItems(boardId);
	const { canEditItems, cardDensity, stripedBoards } = useBoardSettings();
	const multiselect = useBoardMultiselect();
	const searchOpen = useIsBoardSearchOpen(boardId);
	const interaction = cardInteraction({
		multiselect,
		searchOpen,
		canEditItems,
	});
	const boardColor = board?.boardColor.hexCode ?? "";

	const itemCount = board?.items.length ?? 0;
	const isEmpty = board !== undefined && itemCount === 0;
	// The board's search hides every card.
	const isAllHidden = itemCount > 0 && visibleItems.length === 0;

	return (
		<Box
			ref={provided.innerRef}
			{...provided.droppableProps}
			rounded="md"
			{...LIST_DENSITY_STYLES[cardDensity]}
			minH="calc(100dvh - 12rem)"
			h="full"
			// Instant bg avoids a flash when isDraggingOver clears on drop (esp. mobile).
			bg={snapshot.isDraggingOver && boardColor ? `${boardColor}10` : undefined}
			css={{
				"& li": {
					listStyle: "none",
				},
			}}
		>
			{!board && (
				<Box color="red.500" fontSize="lg" textAlign="center" py={8}>
					{t.boardNotFound}
				</Box>
			)}
			{isEmpty && <ColumnMessage heading={t.emptyHeading} body={t.emptyBody} />}
			{isAllHidden && (
				<ColumnMessage
					heading={t.searchNoMatchesHeading}
					body={t.searchNoMatchesBody}
				/>
			)}

			{visibleItems.map((item, index) => (
				<KanbanCard
					key={item.id}
					boardId={boardId}
					item={item}
					index={index}
					color={boardColor}
					interaction={interaction}
					// From the index, not the DOM position: the dragged card's li
					// leaves the list while its drag preview is shown.
					striped={stripedBoards && index % 2 === 1}
				/>
			))}

			<Box listStyleType="none" aria-hidden="true">
				{provided.placeholder}
			</Box>
		</Box>
	);
}
