import { Box, Flex, Splitter, useSplitterContext } from "@chakra-ui/react";
import { Fragment, type ReactNode } from "react";
import { equalSizes } from "./boardLayout";
import { useIsItemDragActive } from "./state/itemDrag";

/** Narrowest a board can be dragged to. */
const MIN_BOARD_WIDTH = "180px";

/**
 * One row of boards. When `resizable`, the boards sit in a Splitter that starts
 * at equal sizes; the parent keys each row by its board ids, so adding, removing
 * or reordering boards starts the row over at equal sizes.
 */
export function BoardSplitterRow({
	boardIds,
	perRow,
	resizable,
	gripAtTop,
	renderBoard,
}: {
	boardIds: Array<string>;
	/** Boards that fit on screen; a row with more is wider and scrolls. */
	perRow: number;
	/** False below `lg`: the row is a plain flex row without handles. */
	resizable: boolean;
	/** In a sideways-scrolling box, where a sticky grip can't follow the screen. */
	gripAtTop: boolean;
	renderBoard: (boardId: string) => ReactNode;
}) {
	// Each board gets 1/perRow of the screen: a short last row keeps the column
	// width of the rows above, and a row with more boards scrolls sideways.
	const width = `${(boardIds.length / Math.max(perRow, 1)) * 100}%`;

	if (!resizable || boardIds.length < 2) {
		return (
			<Flex w={width}>
				{boardIds.map((boardId) => (
					<Box key={boardId} flex="1 1 0" minW="0" px="0.5" data-board-panel="">
						{renderBoard(boardId)}
					</Box>
				))}
			</Flex>
		);
	}

	return (
		<Splitter.Root
			panels={boardIds.map((boardId) => ({
				id: boardId,
				minSize: MIN_BOARD_WIDTH,
			}))}
			defaultSize={equalSizes(boardIds.length)}
			// zag sets overflow:hidden inline, which makes the root the grip's scroll
			// container and pins it mid-row. clip still clips but is no scroll container.
			style={{ overflow: "clip", width }}
		>
			{boardIds.map((boardId, i) => {
				const next = boardIds[i + 1];
				return (
					<Fragment key={boardId}>
						<Splitter.Panel id={boardId} px="0.5" data-board-panel="">
							{renderBoard(boardId)}
						</Splitter.Panel>
						{next !== undefined ? (
							<BoardResizeTrigger
								id={`${boardId}:${next}`}
								gripAtTop={gripAtTop}
							/>
						) : null}
					</Fragment>
				);
			})}
		</Splitter.Root>
	);
}

function BoardResizeTrigger({
	id,
	gripAtTop,
}: {
	id: `${string}:${string}`;
	gripAtTop: boolean;
}) {
	const splitter = useSplitterContext();
	// Off while a card is dragged: the drag preview takes the width of the
	// board under it (useDragMorph), so the boards keep their widths meanwhile.
	// Subscribed here, so a drag re-renders the handles, not the row.
	const disabled = useIsItemDragActive();

	return (
		<Splitter.ResizeTrigger
			id={id}
			disabled={disabled}
			onDoubleClick={() => splitter.resetSizes()}
		>
			{gripAtTop ? (
				// Level with the board headings.
				<Splitter.ResizeTriggerIndicator alignSelf="start" mt="4" />
			) : (
				// Sticky inside the full-height trigger: centred on a short row, and
				// kept in the middle of the screen while a long row scrolls past.
				<Splitter.ResizeTriggerIndicator
					position="sticky"
					top="30dvh"
					bottom="30dvh"
				/>
			)}
		</Splitter.ResizeTrigger>
	);
}
