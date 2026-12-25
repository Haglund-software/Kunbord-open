import { Box } from "@chakra-ui/react/box";
import type {
	DroppableProvided,
	DroppableStateSnapshot,
} from "@hello-pangea/dnd";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import { useBoard } from "@/lib/hooks/boardsStore";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useCardInteraction } from "../state/cardInteraction";
import { useIsItemDragActive } from "../state/itemDrag";
import type { BoardFocusControl } from "../useBoardFocus";
import { ColumnHeader } from "./ColumnHeader";
import { ColumnItems } from "./ColumnItems";
import { ColumnPanel } from "./ColumnPanel";
import { ColumnSearch } from "./ColumnSearch";
import { ColumnToolbar } from "./ColumnToolbar";
import { DragPausedHint } from "./DragPausedHint";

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
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].itemContainer;
	const boardColor = useBoard(boardId)?.boardColor.hexCode ?? "";
	const isDragActive = useIsItemDragActive();
	const isPaused = useCardInteraction(boardId) === "paused";
	const isDropBlocked = isDragActive && isPaused;

	return (
		<Box
			borderWidth="1px"
			rounded="lg"
			borderStyle="solid"
			borderColor={snapshot.isDraggingOver ? boardColor : `${boardColor}60`}
			overflow="hidden"
			p={1}
			// Dimmed while the dragged card can't drop here.
			opacity={isDropBlocked ? 0.45 : 1}
			// Instant opacity/border avoids board flash on drag start/end (esp. mobile).
			_hover={isDragActive ? undefined : { borderColor: boardColor }}
		>
			<ColumnHeader boardId={boardId} boardColor={boardColor} />
			<ColumnToolbar
				boardId={boardId}
				boardColor={boardColor}
				focus={focus}
				isDropBlocked={isDropBlocked}
			/>
			<ColumnPanel isOpen={isPaused}>
				<DragPausedHint>{t.searchPanelDragPausedHint}</DragPausedHint>
			</ColumnPanel>
			<ColumnSearch boardId={boardId} />
			<ColumnItems boardId={boardId} provided={provided} snapshot={snapshot} />
		</Box>
	);
}
