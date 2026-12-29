import { Box } from "@chakra-ui/react/box";
import type {
	DroppableProvided,
	DroppableStateSnapshot,
} from "@hello-pangea/dnd";
import { useAtomValue } from "jotai";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { useBoard, useBoardItemsStatus } from "@/lib/hooks/boardsStore";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useBoardSettings } from "../BoardSettings";
import { LIST_DENSITY_STYLES } from "../card/cardStyles";
import { KanbanCard } from "../card/KanbanCard";
import { useCardInteraction } from "../state/cardInteraction";
import { useVisibleItems } from "../state/visibleItems";
import { ColumnLoadFailed } from "./ColumnLoadFailed";
import { ColumnMessage } from "./ColumnMessage";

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
	const status = useBoardItemsStatus(boardId);
	const { cardDensity, stripedBoards } = useBoardSettings();
	const interaction = useCardInteraction();
	const boardColor = board?.boardColor.hexCode ?? "";

	const itemCount = board?.items.length ?? 0;
	const isEmpty = board !== undefined && status === "ready" && itemCount === 0;
	// The search hides every card.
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
			{board && status === "loading" && <SimpleLoader text={t.loadingItems} />}
			{board && status === "failed" && <ColumnLoadFailed boardId={boardId} />}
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
