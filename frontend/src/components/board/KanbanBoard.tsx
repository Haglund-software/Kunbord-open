import { Box, Stack, useBreakpointValue } from "@chakra-ui/react";
import { DragDropContext, Droppable } from "@hello-pangea/dnd";
import type { ReactNode } from "react";
import { useBoardIds, useBoardItemsStatus } from "@/lib/hooks/boardsStore";
import { useBoardSettings } from "./BoardSettings";
import { BoardSplitterRow } from "./BoardSplitterRow";
import { BOARD_DRAG_SENSORS } from "./boardDragSensors";
import { AUTO_MAX_BOARDS_PER_ROW, arrangeBoards } from "./boardLayout";
import { KanbanCardPreview } from "./card/KanbanCardPreview";
import { KanbanColumn } from "./column/KanbanColumn";
import { useCardInteraction } from "./state/cardInteraction";
import {
	useIsItemDragActive,
	useIsTouchGrab,
	useItemDragHandlers,
} from "./state/itemDrag";
import type { BoardFocusControl } from "./useBoardFocus";
import { useBoardFocus } from "./useBoardFocus";

const NO_BOARDS: Array<string> = [];

/**
 * The boards, in rows, with cards dragged between them. Inside a
 * `BoardSettingsProvider`; key it by workspace so focus mode starts off.
 */
export function KanbanBoard() {
	// Ids only: a board re-renders on its own when its items change
	// (BoardDroppable).
	const boardIds = useBoardIds() ?? NO_BOARDS;
	const { columnLayout, wrapColumns } = useBoardSettings();
	const dragHandlers = useItemDragHandlers();

	// The /_app route is client-only, so read the breakpoint on the first render.
	const breakpointCap =
		useBreakpointValue(AUTO_MAX_BOARDS_PER_ROW, { ssr: false }) ?? 1;
	const isDesktop =
		useBreakpointValue({ base: false, lg: true }, { ssr: false }) ?? false;
	const focus = useBoardFocus(boardIds);

	if (boardIds.length === 0) return null;

	const arrangement = arrangeBoards(boardIds, {
		layout: columnLayout,
		wrap: wrapColumns,
		breakpointCap,
		focusedId: focus.focusedId,
	});

	return (
		<DragDropContext {...dragHandlers}>
			<BoardRowsFrame scrolls={arrangement.kind === "scroll"}>
				{arrangement.rows.map((row) => (
					<BoardSplitterRow
						key={row.key}
						boardIds={row.ids}
						perRow={arrangement.perRow}
						resizable={isDesktop}
						gripAtTop={arrangement.kind === "scroll"}
						renderBoard={(boardId) => (
							<BoardDroppable
								boardId={boardId}
								focus={focus.controlFor(boardId)}
							/>
						)}
					/>
				))}
			</BoardRowsFrame>
		</DragDropContext>
	);
}

/**
 * Holds the rows. Its `data-item-drag` scopes the card-shift timing in app.css
 * to an active drag, so cards don't also animate back into place after the
 * drop. The rows come in as children, so they don't re-render with it.
 */
function BoardRowsFrame({
	scrolls,
	children,
}: {
	scrolls: boolean;
	children: ReactNode;
}) {
	const itemDragAttr = useIsItemDragActive() ? "" : undefined;

	return scrolls ? (
		// overflow-x also makes this box a vertical scroll container, so a
		// sticky grip would stick to the box, not the screen: it sits at the
		// top instead.
		<Box
			w="full"
			overflowX="auto"
			data-item-drag={itemDragAttr}
			data-board-scroller=""
		>
			{children}
		</Box>
	) : (
		<Stack w="full" gap="1" data-item-drag={itemDragAttr}>
			{children}
		</Stack>
	);
}

/**
 * One board's drop target and column. It and the column subscribe to their
 * own board only, so moving a card re-renders the boards it left and entered,
 * not every board.
 */
function BoardDroppable({
	boardId,
	focus,
}: {
	boardId: string;
	focus: BoardFocusControl | undefined;
}) {
	const interaction = useCardInteraction();
	const touchGrab = useIsTouchGrab();
	const itemsLoaded = useBoardItemsStatus(boardId) === "ready";

	return (
		<Droppable
			droppableId={boardId}
			// Not before its items are here: there is no telling where among them
			// the card would land.
			isDropDisabled={interaction === "static" || !itemsLoaded}
			// The dragged card is a separate preview, so it can take the size of
			// the board under the pointer (see useDragMorph). Not for touch: see
			// useIsTouchGrab.
			renderClone={
				touchGrab
					? undefined
					: (provided, snapshot, rubric) => (
							<KanbanCardPreview
								provided={provided}
								snapshot={snapshot}
								boardId={boardId}
								itemId={rubric.draggableId}
							/>
						)
			}
		>
			{(provided, snapshot) => (
				<KanbanColumn
					provided={provided}
					snapshot={snapshot}
					boardId={boardId}
					focus={focus}
				/>
			)}
		</Droppable>
	);
}
