import { Box } from "@chakra-ui/react/box";
import type {
	DroppableProvided,
	DroppableStateSnapshot,
} from "@hello-pangea/dnd";
import { useBoard } from "@/lib/hooks/boardsStore";
import { useBoardSettings } from "../BoardSettings";
import { LIST_DENSITY_OUTSETS } from "../card/cardStyles";
import { useIsItemDragActive } from "../state/itemDrag";
import type { BoardFocusControl } from "../useBoardFocus";
import { ColumnHeader } from "./ColumnHeader";
import { ColumnItems } from "./ColumnItems";
import { ColumnToolbar } from "./ColumnToolbar";

interface KanbanColumnProps {
	boardId: string;
	snapshot: DroppableStateSnapshot;
	provided: DroppableProvided;
	/** The focus button. Without it the button is hidden. */
	focus: BoardFocusControl | undefined;
}

/** A single kanban board column with header and draggable items */
export function KanbanColumn({
	boardId,
	snapshot,
	provided,
	focus,
}: KanbanColumnProps) {
	const boardColor = useBoard(boardId)?.boardColor.hexCode ?? "";
	const isDragActive = useIsItemDragActive();
	const { cardDensity } = useBoardSettings();

	return (
		<Box
			borderWidth="1px"
			rounded="lg"
			borderStyle="solid"
			borderColor={snapshot.isDraggingOver ? boardColor : `${boardColor}60`}
			overflow="hidden"
			p={1}
			// Instant border avoids board flash on drag start/end (esp. mobile).
			_hover={isDragActive ? undefined : { borderColor: boardColor }}
			// Tells boardDragSensors which board the dragged card is over.
			data-drag-over={snapshot.isDraggingOver ? "" : undefined}
		>
			<ColumnHeader boardId={boardId} boardColor={boardColor} />
			<ColumnToolbar boardId={boardId} boardColor={boardColor} focus={focus} />
			<Box {...LIST_DENSITY_OUTSETS[cardDensity]}>
				<ColumnItems
					boardId={boardId}
					provided={provided}
					snapshot={snapshot}
				/>
			</Box>
		</Box>
	);
}
