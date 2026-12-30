import type {
	DraggableProvided,
	DraggableStateSnapshot,
} from "@hello-pangea/dnd";
import { useBoard } from "@/lib/hooks/boardsStore";
import { useBoardSettings } from "../BoardSettings";
import { KanbanCardContent } from "./KanbanCardContent";
import { KanbanCardFrame } from "./KanbanCardFrame";
import { useCardSelection } from "./useCardSelection";
import { useDragMorph } from "./useDragMorph";

interface KanbanCardPreviewProps {
	provided: DraggableProvided;
	snapshot: DraggableStateSnapshot;
	boardId: string;
	itemId: string;
}

/**
 * The card under the pointer during a drag, rendered by the board's
 * `renderClone` into a portal. Unlike the card in the list, its height can
 * follow its content when it resizes to another board.
 */
export function KanbanCardPreview({
	provided,
	snapshot,
	boardId,
	itemId,
}: KanbanCardPreviewProps) {
	const board = useBoard(boardId);
	const item = board?.items.find((i) => i.id === itemId);
	const { cardDensity } = useBoardSettings();
	const selection = useCardSelection(itemId);
	// Resized to the board under the pointer.
	const style = useDragMorph(provided, snapshot);
	const color = board?.boardColor.hexCode ?? "";

	return (
		<KanbanCardFrame
			provided={provided}
			snapshot={snapshot}
			style={style}
			cardDensity={cardDensity}
			color={color}
			striped={false}
			cursor="grab"
		>
			{item ? (
				<KanbanCardContent item={item} color={color} selection={selection} />
			) : null}
		</KanbanCardFrame>
	);
}
